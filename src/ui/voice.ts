import { requireNativeModule } from 'expo-modules-core';

type SpeechInput = { recognize(language: string, prompt: string): Promise<string | null> };

/** Ouvre la dictée d'Android. Renvoie null si l'utilisateur annule ou si rien n'est compris. */
export async function listen(): Promise<string | null> {
  try {
    return await requireNativeModule<SpeechInput>('SpeechInput').recognize('fr-FR', 'Où allez-vous ?');
  } catch {
    throw new Error('Pas de reconnaissance vocale sur cet appareil. Installez l’application Google, puis réessayez.');
  }
}
