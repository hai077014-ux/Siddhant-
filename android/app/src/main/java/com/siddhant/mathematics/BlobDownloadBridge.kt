package com.siddhant.mathematics

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream

/**
 * Handles PDF receipts, ID cards, Excel reports, and backup downloads triggered via
 * blob: or data: URLs inside the WebView (e.g. jsPDF.save(...) exports).
 *
 * Security: verifies the active WebView origin belongs to an allowed HTTPS app host
 * and sanitizes filenames before writing to Downloads or opening a viewer.
 */
class BlobDownloadBridge(
    private val activity: Activity,
    private val webView: WebView,
    private val isAllowedAppUrl: (String?) -> Boolean
) {
    companion object {
        private const val MAX_DECODED_BYTES = 20 * 1024 * 1024 // 20 MB cap
        private val ALLOWED_EXTENSIONS = setOf("pdf", "xls", "xlsx", "csv", "json", "png", "jpg", "jpeg", "txt")
    }

    @JavascriptInterface
    fun saveBase64File(base64Payload: String, rawFileName: String?, rawMimeType: String?) {
        activity.runOnUiThread {
            if (!isAllowedAppUrl(webView.url)) {
                return@runOnUiThread
            }
            val safeFileName = sanitizeFileName(rawFileName, rawMimeType)
            val safeMime = resolveMimeType(safeFileName, rawMimeType)

            Thread {
                try {
                    val cleanBase64 = base64Payload.substringAfter(",", base64Payload).trim()
                    val bytes = Base64.decode(cleanBase64, Base64.DEFAULT)
                    if (bytes.isEmpty() || bytes.size > MAX_DECODED_BYTES) {
                        showToast("File size is invalid for download.")
                        return@Thread
                    }

                    val savedUri = writeFileToDownloads(bytes, safeFileName, safeMime)
                    if (savedUri != null) {
                        showToast("Saved to Downloads: $safeFileName")
                        openDownloadedDocument(savedUri, safeMime)
                    } else {
                        showToast("Could not save file.")
                    }
                } catch (_: Exception) {
                    showToast("Download failed. Please try again.")
                }
            }.start()
        }
    }

    private fun writeFileToDownloads(bytes: ByteArray, fileName: String, mimeType: String): Uri? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                put(MediaStore.Downloads.MIME_TYPE, mimeType)
                put(
                    MediaStore.Downloads.RELATIVE_PATH,
                    "${Environment.DIRECTORY_DOWNLOADS}/SiddhantMath"
                )
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val resolver = activity.contentResolver
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return null
            resolver.openOutputStream(uri)?.use { out ->
                out.write(bytes)
                out.flush()
            }
            values.clear()
            values.put(MediaStore.Downloads.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            return uri
        } else {
            val dir = File(
                activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS),
                "SiddhantMath"
            )
            if (!dir.exists()) dir.mkdirs()
            val outFile = File(dir, fileName)
            FileOutputStream(outFile).use { out ->
                out.write(bytes)
                out.flush()
            }
            return FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.fileprovider",
                outFile
            )
        }
    }

    private fun openDownloadedDocument(uri: Uri, mimeType: String) {
        activity.runOnUiThread {
            try {
                val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, mimeType)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                activity.startActivity(Intent.createChooser(viewIntent, "Open Document"))
            } catch (_: ActivityNotFoundException) {
                Toast.makeText(
                    activity,
                    "File saved in Downloads/SiddhantMath folder.",
                    Toast.LENGTH_LONG
                ).show()
            }
        }
    }

    private fun sanitizeFileName(rawName: String?, mimeType: String?): String {
        val base = (rawName ?: "document")
            .substringAfterLast('/')
            .substringAfterLast('\\')
            .replace(Regex("[^A-Za-z0-9._-]"), "_")
            .trim('.')
            .ifBlank { "siddhant_document" }

        val ext = base.substringAfterLast('.', "").lowercase()
        if (ext in ALLOWED_EXTENSIONS) {
            return base.take(80)
        }
        val inferredExt = when {
            mimeType?.contains("pdf", ignoreCase = true) == true -> "pdf"
            mimeType?.contains("excel", ignoreCase = true) == true ||
                mimeType?.contains("spreadsheet", ignoreCase = true) == true -> "xls"
            mimeType?.contains("json", ignoreCase = true) == true -> "json"
            mimeType?.contains("png", ignoreCase = true) == true -> "png"
            mimeType?.contains("jpeg", ignoreCase = true) == true -> "jpg"
            else -> "pdf"
        }
        return "${base.take(64)}.$inferredExt"
    }

    private fun resolveMimeType(fileName: String, rawMimeType: String?): String {
        val clean = rawMimeType?.substringBefore(';')?.trim()?.lowercase()
        if (!clean.isNullOrBlank() && clean != "application/octet-stream") {
            return clean
        }
        return when (fileName.substringAfterLast('.', "").lowercase()) {
            "pdf" -> "application/pdf"
            "xls" -> "application/vnd.ms-excel"
            "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            "csv" -> "text/csv"
            "json" -> "application/json"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            else -> "application/octet-stream"
        }
    }

    private fun showToast(message: String) {
        activity.runOnUiThread {
            Toast.makeText(activity, message, Toast.LENGTH_SHORT).show()
        }
    }
}
