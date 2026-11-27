/**
 * Audio transcription (OpenAI gpt-4o-transcribe, via the `aiTranscribe` Cloud Function)
 */

import { aiTranscribeFile } from './ai-proxy';

/**
 * Transcribe audio file to text. Speaker labelling is the server's default prompt.
 */
export async function transcribeAudio(uri: string): Promise<string> {
  try {
    return await aiTranscribeFile(uri);
  } catch (error: any) {
    console.error('Whisper transcription error:', error);
    throw new Error(`Transcription failed: ${error.message}`);
  }
}
