package com.local.mobileuploader

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class CommandReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
        if (context == null) return
        if (intent?.action == "com.local.mobileuploader.ENABLE_AUTOMATIC") {
            if (AutomaticPublishingScheduler.setEnabled(context, true)) {
                AutomaticPublishingScheduler.startCycle(context)
            }
        } else if (intent?.action == "com.local.mobileuploader.DISABLE_AUTOMATIC") {
            val task = AutomationStore.task(context)
            if (task != null && AutomationStore.submissionState(context, task) == null) {
                AutomationStore.setStage(context, "automatic_disabled")
            }
            AutomaticPublishingScheduler.setEnabled(context, false)
        } else if (intent?.action == "com.local.mobileuploader.SET_BILIBILI_TITLE") {
            UploaderAccessibilityService.pendingBilibiliTitle = intent.getStringExtra("title")?.trim()
            UploaderAccessibilityService.pendingBilibiliReprintSource = intent.getStringExtra("source")?.trim()
        }
    }
}
