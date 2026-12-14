"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteAccount } from "@/lib/delete-account";
import { checkCode } from "@/lib/email-auth";
import { profilePhoto } from "@/lib/profile-photo";
import { currentUser, endSession } from "@/lib/session";
import {
  addEmailIdentity,
  updateAccount,
  addStreamEntry,
  removeStreamEntry,
  unlinkIdentity,
} from "@/lib/account";
import { syncTwitchAccount } from "@/lib/account-sync";
import { save, type User } from "@/lib/store";

export type SettingsResult = { ok: boolean; message: string };
async function act(
  work: (user: User) => Promise<void> | void,
): Promise<SettingsResult> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Please sign in again." };
  try {
    await work(user);
    revalidatePath("/", "layout");
    return { ok: true, message: "Saved." };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : "Could not save. Try again.",
    };
  }
}
export async function saveSettings(data: FormData) {
  return act((user) => updateAccount(user, data));
}
export async function refreshTwitch() {
  return act((user) => {
    if (user.role !== "streamer") throw new Error("Stream refresh is available to climbers.");
    return syncTwitchAccount(user);
  });
}
export async function addBroadcast(data: FormData) {
  return act((user) => addStreamEntry(user, data));
}
export async function removeBroadcast(kind: string, id: string) {
  return act((user) => removeStreamEntry(user, kind, id));
}
export async function removePhoto() {
  return act((user) => {
    const p = (user.profile ??= {});
    p.avatarUrl = "";
    p.manual = { ...p.manual, avatar: true };
    save();
  });
}
export async function uploadPhoto(data: FormData) {
  return act(async (user) => {
    const avatarUrl = await profilePhoto(data.get("photo"));
    const p = (user.profile ??= {});
    p.avatarUrl = avatarUrl;
    p.manual = { ...p.manual, avatar: true };
    save();
  });
}

export async function disconnectAccount(provider: string) {
  return act((user) => unlinkIdentity(user, provider));
}

export async function connectEmail(email: string, code: string) {
  return act(user => addEmailIdentity(user, checkCode(email, code)));
}

/** Deletes the signed-in account after the person typed DELETE, then signs them out. */
export async function deleteMyAccount(confirm: string): Promise<SettingsResult> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Please sign in again." };
  if (confirm.trim().toUpperCase() !== "DELETE") return { ok: false, message: "Type DELETE to confirm." };
  try {
    deleteAccount(user);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not delete your account. Try again." };
  }
  await endSession();
  revalidatePath("/", "layout");
  redirect("/");
}
