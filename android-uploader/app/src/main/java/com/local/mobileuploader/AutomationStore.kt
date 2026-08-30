package com.local.mobileuploader

import android.content.Context

object AutomationStore {
    private const val PREFERENCES = "automation"
    private const val TASK = "active_task"
    private const val STAGE = "stage"
    private const val CYCLE_RUNNING = "cycle_running"
    private const val CYCLE_INDEX = "cycle_index"
    private const val CYCLE_VIDEO_PATH = "cycle_video_path"
    private const val LAST_ACTION = "last_action"
    private const val SUBMISSION_PREFERENCES = "submission_ledger"

    fun save(context: Context, task: PublishingTask, stage: String) {
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit()
            .putString(TASK, task.toJson()).putString(STAGE, stage).apply()
    }

    fun task(context: Context): PublishingTask? = context
        .getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
        .getString(TASK, null)?.let(PublishingTask::fromJson)

    fun stage(context: Context): String = context
        .getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
        .getString(STAGE, "") ?: ""

    fun setStage(context: Context, stage: String) {
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putString(STAGE, stage).apply()
    }

    fun setLastAction(context: Context, action: String) {
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putString(LAST_ACTION, action).apply()
    }

    fun lastAction(context: Context): String = context
        .getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
        .getString(LAST_ACTION, "") ?: ""

    fun recordSubmitIntent(context: Context, task: PublishingTask): Boolean = context
        .getSharedPreferences(SUBMISSION_PREFERENCES, Context.MODE_PRIVATE).edit()
        .putString("${task.platform}:${task.id}", "intent:${System.currentTimeMillis()}").commit()

    fun markSubmitClicked(context: Context, task: PublishingTask) {
        context.getSharedPreferences(SUBMISSION_PREFERENCES, Context.MODE_PRIVATE).edit()
            .putString("${task.platform}:${task.id}", "clicked:${System.currentTimeMillis()}").commit()
    }

    fun markSubmitConfirmed(context: Context, task: PublishingTask) {
        context.getSharedPreferences(SUBMISSION_PREFERENCES, Context.MODE_PRIVATE).edit()
            .putString("${task.platform}:${task.id}", "confirmed:${System.currentTimeMillis()}").commit()
    }

    fun submissionState(context: Context, task: PublishingTask): String? = context
        .getSharedPreferences(SUBMISSION_PREFERENCES, Context.MODE_PRIVATE)
        .getString("${task.platform}:${task.id}", null)?.substringBefore(':')

    fun clearTask(context: Context) {
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit()
            .remove(TASK).remove(STAGE).remove(LAST_ACTION).apply()
    }

    fun startCycle(context: Context) {
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit()
            .putBoolean(CYCLE_RUNNING, true).putInt(CYCLE_INDEX, 0).apply()
    }

    fun resumeCycleFromTask(context: Context, task: PublishingTask) {
        val index = PublishingPlatform.ALL.indexOfFirst { it.id == task.platform }.coerceAtLeast(0)
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit()
            .putBoolean(CYCLE_RUNNING, true)
            .putInt(CYCLE_INDEX, index)
            .putString(CYCLE_VIDEO_PATH, task.videoPath)
            .apply()
    }

    fun isCycleRunning(context: Context): Boolean = context
        .getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).getBoolean(CYCLE_RUNNING, false)

    fun setCycleVideoPath(context: Context, videoPath: String) {
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putString(CYCLE_VIDEO_PATH, videoPath).apply()
    }

    fun cycleVideoPath(context: Context): String? = context
        .getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).getString(CYCLE_VIDEO_PATH, null)

    fun advanceCycle(context: Context): String? {
        val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
        if (!preferences.getBoolean(CYCLE_RUNNING, false)) return null
        val nextIndex = preferences.getInt(CYCLE_INDEX, 0) + 1
        if (nextIndex >= PublishingPlatform.ALL.size) return null
        preferences.edit().putInt(CYCLE_INDEX, nextIndex).apply()
        return PublishingPlatform.ALL[nextIndex].id
    }

    fun clearCycle(context: Context) {
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit()
            .remove(CYCLE_RUNNING).remove(CYCLE_INDEX).apply()
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().remove(CYCLE_VIDEO_PATH).apply()
    }

    fun clear(context: Context) {
        clearTask(context)
        clearCycle(context)
    }
}
