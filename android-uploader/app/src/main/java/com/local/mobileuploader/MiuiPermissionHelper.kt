package com.local.mobileuploader

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings

object MiuiPermissionHelper {
    fun openAppPermissions(context: Context) {
        val miuiIntents = listOf(
            Intent("miui.intent.action.APP_PERM_EDITOR")
                .setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity")
                .putExtra("extra_pkgname", context.packageName),
            Intent("miui.intent.action.APP_PERM_EDITOR")
                .setPackage("com.miui.securitycenter")
                .putExtra("extra_pkgname", context.packageName)
        )
        val fallback = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:${context.packageName}")
        )
        val target = miuiIntents.firstOrNull { it.resolveActivity(context.packageManager) != null } ?: fallback
        target.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(target)
    }
}
