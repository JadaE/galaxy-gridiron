package expo.modules.ggapkupdater

import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.os.Build
import androidx.core.content.FileProvider
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

// JC-418 (P2-2 / JC-37 spec): download -> hash on disk -> signing check -> system installer.
// The JS side (src/apkInstall.ts) decides; this module only does the native steps.
// Files live ONLY in <cache>/gg-updates/, named update-<digits>.apk.
class GgApkUpdaterModule : Module() {
  private val maxBytes = 200L * 1024 * 1024
  private val nameRe = Regex("^update-[0-9]{1,9}\\.apk$")

  private val context get() = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "No context", null)
  private fun dir(): File = File(context.cacheDir, "gg-updates").apply { mkdirs() }

  /** Only paths that resolve inside <cache>/gg-updates/ with our file-name pattern are ever touched. */
  private fun safeFile(path: String): File {
    val f = File(path).canonicalFile
    if (f.parentFile?.canonicalPath != dir().canonicalPath || !nameRe.matches(f.name)) {
      throw CodedException("ERR_BAD_PATH", "Path outside the update folder", null)
    }
    return f
  }

  private fun certHexes(info: PackageInfo?): List<String> {
    if (info == null) return emptyList()
    val sigs: Array<Signature>? = if (Build.VERSION.SDK_INT >= 28) {
      val si = info.signingInfo ?: return emptyList()
      if (si.hasMultipleSigners()) si.apkContentsSigners else si.signingCertificateHistory?.let { h -> if (h.isEmpty()) h else arrayOf(h.last()) }
    } else {
      @Suppress("DEPRECATION") info.signatures
    }
    val md = { b: ByteArray -> MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) } }
    return sigs?.map { md(it.toByteArray()) }?.distinct()?.sorted() ?: emptyList()
  }

  @Suppress("DEPRECATION")
  private fun flags(): Int = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES

  override fun definition() = ModuleDefinition {
    Name("GgApkUpdater")

    AsyncFunction("download") { url: String, fileName: String ->
      if (!url.startsWith("https://")) throw CodedException("ERR_BAD_URL", "https only", null)
      if (!nameRe.matches(fileName)) throw CodedException("ERR_BAD_NAME", "Bad file name", null)
      val out = File(dir(), fileName)
      out.delete()
      val conn = (URL(url).openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = false // the app allow-lists the exact URL; never follow a redirect elsewhere
        connectTimeout = 15_000
        readTimeout = 60_000
        requestMethod = "GET"
      }
      try {
        if (conn.responseCode != 200) throw CodedException("ERR_HTTP", "HTTP " + conn.responseCode, null)
        val len = conn.contentLengthLong
        if (len > maxBytes) throw CodedException("ERR_TOO_BIG", "Too big", null)
        var total = 0L
        conn.inputStream.use { inp ->
          FileOutputStream(out).use { o ->
            val buf = ByteArray(64 * 1024)
            while (true) {
              val n = inp.read(buf)
              if (n < 0) break
              total += n
              if (total > maxBytes) throw CodedException("ERR_TOO_BIG", "Too big", null)
              o.write(buf, 0, n)
            }
          }
        }
        mapOf("path" to out.absolutePath, "size" to total.toDouble(), "contentLength" to len.toDouble())
      } catch (e: Throwable) {
        out.delete()
        throw e
      } finally {
        conn.disconnect()
      }
    }

    AsyncFunction("sha256File") { path: String ->
      val f = safeFile(path)
      val md = MessageDigest.getInstance("SHA-256")
      FileInputStream(f).use { inp ->
        val buf = ByteArray(64 * 1024)
        while (true) {
          val n = inp.read(buf)
          if (n < 0) break
          md.update(buf, 0, n)
        }
      }
      md.digest().joinToString("") { "%02x".format(it) }
    }

    AsyncFunction("archiveSigningInfo") { path: String ->
      val f = safeFile(path)
      val info = context.packageManager.getPackageArchiveInfo(f.absolutePath, flags())
      mapOf("packageName" to (info?.packageName ?: ""), "certs" to certHexes(info))
    }

    AsyncFunction("selfSigningInfo") {
      val info = context.packageManager.getPackageInfo(context.packageName, flags())
      mapOf("packageName" to context.packageName, "certs" to certHexes(info))
    }

    AsyncFunction("installApk") { path: String ->
      val f = safeFile(path)
      val uri = FileProvider.getUriForFile(context, context.packageName + ".ggapkupdater", f)
      val intent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(uri, "application/vnd.android.package-archive")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
    }

    AsyncFunction("deleteFile") { path: String ->
      safeFile(path).delete()
    }

    AsyncFunction("clearUpdates") {
      var n = 0
      dir().listFiles()?.forEach { if (it.delete()) n++ }
      n
    }
  }
}
