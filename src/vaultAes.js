import { pbkdf2Native } from './tracker';
import { AESEncryptionKey, AESSealedData, aesEncryptAsync, aesDecryptAsync } from 'expo-crypto';

/**
 * AES-256-GCM through the phone's native crypto (expo-crypto). Both sides use the "combined" layout:
 * 12-byte IV, then the ciphertext, then the 16-byte tag. `aad` is authenticated but not stored.
 */
export const nativeAes = {
  // The phone's own PBKDF2 (null on a build without it, then the JS one is used); src/vaultCrypto.js checks it against known answers first.
  pbkdf2: (pass, salt, iterations, length) => pbkdf2Native(pass, salt, iterations, length),
  async seal(keyBytes, plain, aad) {
    const key = await AESEncryptionKey.import(keyBytes);
    const sealed = await aesEncryptAsync(plain, key, { additionalData: aad });
    return sealed.combined('bytes');
  },
  async open(keyBytes, combined, aad) {
    const key = await AESEncryptionKey.import(keyBytes);
    return aesDecryptAsync(AESSealedData.fromCombined(combined), key, { additionalData: aad });
  },
};
