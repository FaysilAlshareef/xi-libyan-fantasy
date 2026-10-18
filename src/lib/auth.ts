import "server-only";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import type { Admin } from "@/db/schema";
import type { T } from "./i18n";

const COOKIE = "xi_admin";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function secret() {
  const s = process.env.SESSION_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is not set");
  return "dev-secret-change-me";
}

const sign = (value: string) => createHmac("sha256", secret()).update(value).digest("base64url");

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a), bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/* ------------------------------ passwords ------------------------------ */

export function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password: string, stored: string) {
  const [algo, salt, hash] = stored.split("$");
  if (algo !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = scryptSync(password, Buffer.from(salt, "base64"), expected.length);
  return timingSafeEqual(actual, expected);
}

export function validatePassword(p: string, t: T) {
  if (p.length < 8) throw new Error(t("m.passwordShort"));
}

export const normalizeUsername = (u: string) => u.trim().toLowerCase();

export function validateUsername(u: string, t: T) {
  if (!/^[a-z0-9._-]{3,32}$/.test(u)) throw new Error(t("m.usernameRule"));
}

/**
 * Setup key for creating the first (main) admin on a fresh install.
 * Uses ADMIN_PASSWORD from the environment; "admin" only in local development.
 */
export function checkSetupKey(input: string) {
  const key = process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === "production" ? "" : "admin");
  return !!key && safeEqual(input, key);
}

/* ------------------------------- sessions ------------------------------- */

export async function createSession(admin: Admin) {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const payload = `${admin.id}.${admin.sessionVersion}.${exp}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

/** The signed-in admin, or null. Sessions die when the admin is deactivated or changes password. */
export const currentAdmin = cache(async (): Promise<Admin | null> => {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  const [id, ver, exp, sig] = parts;
  if (!safeEqual(sig, sign(`${id}.${ver}.${exp}`)) || Number(exp) < Date.now() / 1000) return null;
  const [admin] = await db.select().from(schema.admins).where(eq(schema.admins.id, Number(id)));
  if (!admin || !admin.active || admin.sessionVersion !== Number(ver)) return null;
  return admin;
});

export async function requireAdmin(): Promise<Admin> {
  const admin = await currentAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}

export async function requireOwner(): Promise<Admin> {
  const admin = await requireAdmin();
  if (admin.role !== "owner") redirect("/admin?error=owner");
  return admin;
}

export async function hasAnyAdmin() {
  const rows = await db.select({ id: schema.admins.id }).from(schema.admins).limit(1);
  return rows.length > 0;
}

/* -------------------------------- audit -------------------------------- */

/** `action` is an i18n key (e.g. "act.saveTeam") so the log reads in each viewer's language. */
export async function audit(admin: Pick<Admin, "id" | "displayName" | "username"> | null, action: string, detail = "") {
  await db.insert(schema.auditLog).values({
    adminId: admin?.id ?? null,
    adminName: admin ? `${admin.displayName} (@${admin.username})` : "system",
    action,
    detail: detail.slice(0, 2000),
  });
}
