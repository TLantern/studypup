/**
 * Client for the AI Cloud Functions (functions/src/index.ts → aiChat,
 * aiTranscribe, aiExtractText).
 *
 * The OpenAI key lives only in the server-side OPENAI_API_KEY secret — never in
 * the app bundle. Every call is authenticated with the user's Firebase session.
 *
 * Files: small ones go inline as base64; larger ones are staged in Storage at
 * `ai-uploads/{uid}/{id}` (callable requests cap at 10 MB) and deleted by the
 * function after use.
 */

import { getFunctions, httpsCallable } from 'firebase/functions';
import { ref as storageRef, uploadBytes } from 'firebase/storage';
import * as FileSystem from 'expo-file-system/legacy';
import { getFirebase } from './firebase';

const REGION = 'us-east1'; // must match functions/src/index.ts
const MAX_INLINE_BYTES = 5 * 1024 * 1024;

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

function call<Req, Res>(name: string): (data: Req) => Promise<Res> {
  const { app, auth } = getFirebase();
  if (!auth.currentUser) throw new Error('Sign in to use AI features.');
  const fn = httpsCallable<Req, Res>(getFunctions(app, REGION), name);
  return async (data) => (await fn(data)).data;
}

type FilePayload = { base64: string } | { path: string };

async function prepareFile(uri: string): Promise<FilePayload> {
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) throw new Error('File not found on device.');
  const size = 'size' in info && typeof info.size === 'number' ? info.size : null;

  if (size !== null && size <= MAX_INLINE_BYTES) {
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    return { base64 };
  }

  // Too big (or unknown size) for an inline request — stage it in Storage.
  const { storage, auth } = getFirebase();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in to use AI features.');
  const path = `ai-uploads/${uid}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const blob = await (await fetch(uri)).blob();
  await uploadBytes(storageRef(storage, path), blob);
  return { path };
}

/** Chat completion → text. Set `json: true` for JSON-mode output. */
export async function aiChat(
  messages: ChatMessage[],
  options?: { model?: string; temperature?: number; maxTokens?: number; json?: boolean }
): Promise<string> {
  const res = await call<unknown, { content: string }>('aiChat')({ messages, ...options });
  return res.content;
}

/** Transcribe a local audio file. */
export async function aiTranscribeFile(uri: string, options?: { prompt?: string }): Promise<string> {
  const ext = uri.split('?')[0].split('.').pop()?.toLowerCase();
  const file = await prepareFile(uri);
  const res = await call<unknown, { text: string }>('aiTranscribe')({ ...file, ext, prompt: options?.prompt });
  return res.text;
}

/** OCR a local image, or extract the text of a local PDF. */
export async function aiExtractFile(uri: string, kind: 'pdf' | 'image', mime?: string): Promise<string> {
  const file = await prepareFile(uri);
  const res = await call<unknown, { text: string }>('aiExtractText')({ ...file, kind, mime });
  return res.text;
}
