package com.local.mobileuploader

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.ContentValues
import android.content.Intent
import android.os.IBinder
import android.provider.MediaStore
import java.io.File

class UploaderWorkerService : Service() {
    companion object {
        const val ACTION_RUN_ONCE = "com.local.mobileuploader.RUN_ONCE"
        const val EXTRA_PLATFORM = "platform"
        const val EXTRA_AUTOMATIC_CYCLE = "automatic_cycle"
        const val EXTRA_VIDEO_PATH = "video_path"
        private const val CHANNEL_ID = "publishing"
        private const val NOTIFICATION_ID = 1001
    }

    override fun onCreate() {
        super.onCreate()
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "视频发布任务", NotificationManager.IMPORTANCE_LOW))
        startForeground(NOTIFICATION_ID, Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle("自动上传助手")
            .setContentText("正在准备发布任务")
            .setOngoing(true)
            .build())
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_RUN_ONCE) {
            val platform = intent.getStringExtra(EXTRA_PLATFORM) ?: "bilibili"
            val automaticCycle = intent.getBooleanExtra(EXTRA_AUTOMATIC_CYCLE, false)
            val videoPath = intent.getStringExtra(EXTRA_VIDEO_PATH)
            Thread { runOnce(platform, automaticCycle, videoPath) }.start()
        }
        return START_NOT_STICKY
    }

    private fun runOnce(platformId: String, automaticCycle: Boolean, cycleVideoPath: String?) {
        val api = PublishingApi(this)
        var task: PublishingTask? = null
        try {
            val platform = PublishingPlatform.require(platformId)
            val activeTask = AutomationStore.task(this)
            if (activeTask != null && AutomationStore.stage(this) == "published_pending_sync") {
                val activePlatform = PublishingPlatform.require(activeTask.platform)
                api.updateTask(activeTask.id, "published", "${activePlatform.label}发布成功（补同步）")
                val continueAutomatically = AutomationStore.isCycleRunning(this)
                AutomationStore.clearTask(this)
                notify("${activePlatform.label}发布结果已补同步，不会重复投稿")
                if (continueAutomatically) AutomaticPublishingScheduler.continueCycle(this)
                return
            }
            if (activeTask != null) {
                val activePlatform = PublishingPlatform.require(activeTask.platform)
                val launch = packageManager.getLaunchIntentForPackage(activePlatform.packageName)
                    ?: throw IllegalStateException("手机未安装${activePlatform.label}")
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(launch)
                notify("正在恢复${activePlatform.label}；若未自动打开，请点此继续", launch)
                return
            }
            task = api.claimNextTask(platform.id, cycleVideoPath)
            if (task == null) {
                notify("暂无待发布的${platform.label}任务")
                if (automaticCycle) AutomaticPublishingScheduler.continueCycle(this)
                return
            }
            if (automaticCycle && cycleVideoPath.isNullOrBlank()) AutomationStore.setCycleVideoPath(this, task.videoPath)
            if (task.status == "uploading" || task.status == "waiting_for_confirmation") {
                AutomationStore.save(this, task, "waiting_for_confirmation")
                notify("${platform.label}存在已提交或结果未知的任务，已停止以防重复投稿")
                return
            }
            api.updateTask(task.id, "downloading", "手机下载视频")
            val temporary = File(cacheDir, "publishing-${task.id}.mp4")
            api.downloadVideo(task, temporary)
            val values = ContentValues().apply {
                put(MediaStore.Video.Media.DISPLAY_NAME, "auto_publish_${task.id}.mp4")
                put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/AutoUploader")
                put(MediaStore.Video.Media.IS_PENDING, 1)
            }
            val uri = contentResolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("无法写入手机媒体库")
            contentResolver.openOutputStream(uri)?.use { output -> temporary.inputStream().use { it.copyTo(output) } }
                ?: throw IllegalStateException("无法打开手机媒体文件")
            contentResolver.update(uri, ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }, null, null)
            temporary.delete()

            AutomationStore.save(this, task, "launching")
            api.updateTask(task.id, "preparing", "视频已写入媒体库，正在启动${platform.label}")
            val launch = packageManager.getLaunchIntentForPackage(platform.packageName)
                ?: throw IllegalStateException("手机未安装${platform.label}")
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(launch)
            notify("正在操作${platform.label}；若未自动打开，请点此继续", launch)
        } catch (error: Throwable) {
            val message = error.message ?: error.javaClass.simpleName
            task?.let {
                runCatching { api.updateTask(it.id, "failed", "手机准备发布失败", message) }
                AutomationStore.clearTask(this)
            }
            if (automaticCycle) AutomaticPublishingScheduler.continueCycle(this)
            notify("任务失败：$message")
        } finally {
            stopForeground(STOP_FOREGROUND_DETACH)
            stopSelf()
        }
    }

    private fun notify(message: String, launchIntent: Intent? = null) {
        val builder = Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_upload)
                .setContentTitle("自动上传助手")
                .setContentText(message)
                .setAutoCancel(true)
        launchIntent?.let {
            val pendingIntent = PendingIntent.getActivity(
                this,
                it.component?.packageName.hashCode(),
                Intent(it).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            builder.setContentIntent(pendingIntent)
        }
        getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, builder.build())
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
