package expo.modules.nativetools

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * PBKDF2-HMAC-SHA256 (RFC 8018) over the password BYTES, written out by hand on purpose.
 *
 * javax.crypto's PBEKeySpec takes a CharArray and encodes it itself (UTF-16 / its own rules), which is NOT byte-equivalent
 * to the JavaScript side (src/vaultCrypto.js pbkdf2Sha256), which uses the UTF-8 bytes of the password as the HMAC key.
 * Files made by the JS code must open here and the reverse, so the loop below keys a Mac with the raw bytes.
 *
 * Self-test vectors (RFC 7914 section 11 / RFC 6070 style, HMAC-SHA256):
 *   P="passwd",   S="salt", c=1,    dkLen=64 -> 55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc
 *                                               49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783
 *   P="password", S="salt", c=1,    dkLen=32 -> 120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b
 *   P="password", S="salt", c=2,    dkLen=32 -> ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43
 *   P="password", S="salt", c=4096, dkLen=32 -> c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a
 */
object Pbkdf2 {
  const val MIN_ITERATIONS = 1000
  const val MAX_ITERATIONS = 5_000_000
  const val MIN_LENGTH = 16
  const val MAX_LENGTH = 64

  /** Throws IllegalArgumentException when iterations or lengthBytes are outside the allowed range. */
  fun derive(password: ByteArray, salt: ByteArray, iterations: Int, lengthBytes: Int): ByteArray {
    if (iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) throw IllegalArgumentException("iterations out of range")
    if (lengthBytes < MIN_LENGTH || lengthBytes > MAX_LENGTH) throw IllegalArgumentException("lengthBytes out of range")
    return deriveUnchecked(password, salt, iterations, lengthBytes)
  }

  /** The bare algorithm, no range checks (so a test can run the small RFC vectors). */
  fun deriveUnchecked(password: ByteArray, salt: ByteArray, iterations: Int, lengthBytes: Int): ByteArray {
    // An empty key is rejected by SecretKeySpec; HMAC pads a short key with zeros, so one zero byte is equivalent.
    val keyBytes = if (password.isEmpty()) ByteArray(1) else password
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(keyBytes, "HmacSHA256"))
    val out = ByteArray(lengthBytes)
    val u = ByteArray(32)
    val t = ByteArray(32)
    val blocks = (lengthBytes + 31) / 32
    for (block in 1..blocks) {
      mac.update(salt)
      mac.update(byteArrayOf((block ushr 24).toByte(), (block ushr 16).toByte(), (block ushr 8).toByte(), block.toByte()))
      mac.doFinal(u, 0)                      // U1
      System.arraycopy(u, 0, t, 0, 32)
      for (i in 1 until iterations) {
        mac.update(u)                        // consumed before doFinal writes, so u can be reused as the output
        mac.doFinal(u, 0)
        for (j in 0 until 32) t[j] = (t[j].toInt() xor u[j].toInt()).toByte()
      }
      val off = (block - 1) * 32
      System.arraycopy(t, 0, out, off, minOf(32, lengthBytes - off))
    }
    java.util.Arrays.fill(u, 0.toByte())
    java.util.Arrays.fill(t, 0.toByte())
    return out
  }
}
