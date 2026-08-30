package com.local.mobileuploader

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent

object AutomaticPublishingScheduler {
    private const val PREFERENCES = "uploader"
    private const val ENABLED = "automatic_publishing_enabled"
    private const val JOB_ID = 4_001
    private const val INTERVAL_MILLIS = 60L * 60L * 1_000L

    fun isEnabled(context: Context): Boolean = context
        .getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
        .getBoolean(ENABLED, false)

    fun setEnabled(context: Context, enabled: Boolean): Boolean {
        if (!enabled) {
            context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putBoolean(ENABLED, false).commit()
            cancel(context)
            context.stopService(Intent(context, UploaderWorkerService::class.java))
            return true
        }
        return try {
            context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putBoolean(ENABLED, true).commit()
            schedule(context)
            true
        } catch (_: Throwable) {
            context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putBoolean(ENABLED, false).commit()
            cancel(context)
            false
        }
    }

    fun schedule(context: Context) {
        if (!isEnabled(context)) return
        val job = JobInfo.Builder(JOB_ID, ComponentName(context, AutomaticPublishingJobService::class.java))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPersisted(true)
            .setPeriodic(INTERVAL_MILLIS)
            .build()
        val result = context.getSystemService(JobScheduler::class.java).schedule(job)
        if (result != JobScheduler.RESULT_SUCCESS) throw IllegalStateException("系统拒绝注册每小时自动任务")
    }

    fun cancel(context: Context) {
        context.getSystemService(JobScheduler::class.java).cancel(JOB_ID)
        AutomationStore.clearCycle(context)
    }

    fun startCycle(context: Context) {
        if (!isEnabled(context)) return
        val activeTask = AutomationStore.task(context)
        if (activeTask != null) {
            if (AutomationStore.stage(context) == "automatic_disabled") {
                AutomationStore.setStage(context, "launching")
            }
            if (!AutomationStore.isCycleRunning(context)) AutomationStore.resumeCycleFromTask(context, activeTask)
            launchPlatform(context, activeTask.platform)
            return
        }
        if (AutomationStore.isCycleRunning(context)) return
        AutomationStore.startCycle(context)
        launchPlatform(context, PublishingPlatform.ALL.first().id)
    }

    fun launchPlatform(context: Context, platform: String) {
        context.startForegroundService(Intent(context, UploaderWorkerService::class.java)
            .setAction(UploaderWorkerService.ACTION_RUN_ONCE)
            .putExtra(UploaderWorkerService.EXTRA_PLATFORM, platform)
            .putExtra(UploaderWorkerService.EXTRA_VIDEO_PATH, AutomationStore.cycleVideoPath(context))
            .putExtra(UploaderWorkerService.EXTRA_AUTOMATIC_CYCLE, true))
    }

    fun continueCycle(context: Context) {
        val next = AutomationStore.advanceCycle(context)
        if (next == null) AutomationStore.clearCycle(context) else launchPlatform(context, next)
    }
}

class AutomaticPublishingJobService : JobService() {
    override fun onStartJob(params: JobParameters?): Boolean {
        AutomaticPublishingScheduler.startCycle(this)
        jobFinished(params, false)
        return false
    }

    override fun onStopJob(params: JobParameters?): Boolean = true
}
