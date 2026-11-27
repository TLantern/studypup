/**
 * OCR for images. Uses OpenAI Vision via the `aiExtractText` Cloud Function
 * (Tesseract.js requires Worker, which React Native does not have).
 */

import { aiExtractFile } from './ai-proxy';

export async function extractTextFromImage(uri: string): Promise<string> {
  try {
    return await aiExtractFile(uri, 'image');
  } catch (error: any) {
    console.error('OCR error:', error);
    throw new Error(`OCR failed: ${error.message}`);
  }
}
