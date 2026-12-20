package com.devilai.assistant

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.ContactsContract
import android.provider.Settings
import android.webkit.JavascriptInterface
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder

/**
 * Safe Android WebView bridge exposed as window.DevilNativeBridge.
 * Only executes allowlisted, validated native actions — never arbitrary scripts.
 */
class DevilNativeBridge(private val context: Context) {

    private val allowedPackages = setOf(
        "com.whatsapp",
        "com.whatsapp.w4b",
        "com.google.android.youtube",
        "com.instagram.android",
        "com.android.chrome",
        "com.google.android.apps.maps",
        "com.google.android.gm",
        "com.spotify.music",
        "com.android.settings",
        "com.android.dialer"
    )

    private fun sanitizePhone(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null
        if (!Regex("^[+]?[0-9\\s\\-().]{7,20}$").matches(trimmed)) return null
        val hasPlus = trimmed.startsWith("+")
        val digits = trimmed.filter { it.isDigit() }
        if (digits.length !in 7..15) return null
        return if (hasPlus) "+$digits" else digits
    }

    @JavascriptInterface
    fun isAppInstalled(packageName: String): Boolean {
        if (!allowedPackages.contains(packageName)) return false
        return try {
            context.packageManager.getPackageInfo(packageName, 0)
            true
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun launchApp(packageName: String, scheme: String?): String {
        if (!allowedPackages.contains(packageName)) {
            return "app_not_allowlisted"
        }

        return try {
            val intent = when (packageName) {
                "com.android.settings" -> Intent(Settings.ACTION_SETTINGS)
                "com.android.dialer" -> Intent(Intent.ACTION_DIAL)
                else -> context.packageManager.getLaunchIntentForPackage(packageName)
            }

            if (intent != null) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
                return "ok"
            }

            if (!scheme.isNullOrBlank()) {
                val schemeUri = Uri.parse(scheme)
                if (schemeUri.scheme in setOf("whatsapp", "vnd.youtube", "instagram", "googlechrome", "geo", "googlegmail", "spotify", "tel")) {
                    val fallback = Intent(Intent.ACTION_VIEW, schemeUri).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    context.startActivity(fallback)
                    return "ok"
                }
            }

            "not_installed"
        } catch (_: Exception) {
            "launch_failed"
        }
    }

    @JavascriptInterface
    fun openWhatsApp(phoneNumber: String, message: String): String {
        val whatsappPkg = when {
            isAppInstalled("com.whatsapp") -> "com.whatsapp"
            isAppInstalled("com.whatsapp.w4b") -> "com.whatsapp.w4b"
            else -> null
        } ?: return "not_installed"

        return try {
            val cleanPhone = if (phoneNumber.isNotBlank()) sanitizePhone(phoneNumber) else null
            if (phoneNumber.isNotBlank() && cleanPhone == null) {
                return "invalid_phone"
            }

            val digits = cleanPhone?.filter { it.isDigit() } ?: ""
            val safeMessage = message.trim().take(500)

            val intent = if (digits.isNotEmpty() || safeMessage.isNotEmpty()) {
                val url = buildString {
                    append("https://api.whatsapp.com/send?")
                    if (digits.isNotEmpty()) {
                        append("phone=").append(digits)
                        if (safeMessage.isNotEmpty()) append("&")
                    }
                    if (safeMessage.isNotEmpty()) {
                        append("text=").append(URLEncoder.encode(safeMessage, "UTF-8"))
                    }
                }
                Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                    setPackage(whatsappPkg)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            } else {
                context.packageManager.getLaunchIntentForPackage(whatsappPkg)?.apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                } ?: return "not_installed"
            }

            context.startActivity(intent)
            "ok"
        } catch (_: Exception) {
            "launch_failed"
        }
    }

    @JavascriptInterface
    fun makePhoneCall(phoneNumber: String): String {
        val clean = sanitizePhone(phoneNumber) ?: return "invalid_phone"
        val telUri = Uri.parse("tel:$clean")

        return try {
            val hasCallPermission = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.CALL_PHONE
            ) == PackageManager.PERMISSION_GRANTED

            val intent = if (hasCallPermission) {
                Intent(Intent.ACTION_CALL, telUri)
            } else {
                Intent(Intent.ACTION_DIAL, telUri)
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            "ok"
        } catch (_: Exception) {
            "call_failed"
        }
    }

    @JavascriptInterface
    fun lookupContacts(query: String): String {
        val hasReadPermission = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.READ_CONTACTS
        ) == PackageManager.PERMISSION_GRANTED

        if (!hasReadPermission) {
            return "[]"
        }

        val normalizedQuery = query.trim().lowercase()
        val results = JSONArray()
        val projection = arrayOf(
            ContactsContract.CommonDataKinds.Phone._ID,
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        )

        return try {
            context.contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                projection,
                null,
                null,
                "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} ASC"
            )?.use { cursor ->
                val idIdx = cursor.getColumnIndexOrThrow(ContactsContract.CommonDataKinds.Phone._ID)
                val nameIdx = cursor.getColumnIndexOrThrow(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                val numIdx = cursor.getColumnIndexOrThrow(ContactsContract.CommonDataKinds.Phone.NUMBER)
                val seen = mutableSetOf<String>()

                while (cursor.moveToNext() && results.length() < 50) {
                    val id = cursor.getString(idIdx) ?: continue
                    val name = cursor.getString(nameIdx)?.trim() ?: continue
                    val number = cursor.getString(numIdx)?.trim() ?: continue
                    val clean = sanitizePhone(number) ?: continue

                    val key = "$name|$clean"
                    if (seen.contains(key)) continue

                    if (normalizedQuery.isEmpty() || name.lowercase().contains(normalizedQuery)) {
                        seen.add(key)
                        val obj = JSONObject().apply {
                            put("id", "native-$id")
                            put("name", name)
                            put("phoneNumber", clean)
                            put("aliases", JSONArray())
                        }
                        results.put(obj)
                    }
                }
            }
            results.toString()
        } catch (_: Exception) {
            "[]"
        }
    }

    @JavascriptInterface
    fun getDeviceInfo(): String {
        val obj = JSONObject().apply {
            put("platform", "android-webview")
            put("hasContactsPermission",
                ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED)
            put("hasCallPermission",
                ContextCompat.checkSelfPermission(context, Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED)
            put("hasMicPermission",
                ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
        }
        return obj.toString()
    }
}
