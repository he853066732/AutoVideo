package com.local.mobileuploader

import android.content.Context
import android.provider.Settings
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

class PublishingApi(private val context: Context) {
    private val preferences = context.getSharedPreferences("uploader", Context.MODE_PRIVATE)
    private val serverUrl: String
        get() = preferences.getString("server_url", "")?.trimEnd('/')
            ?.takeIf { it.startsWith("http://") || it.startsWith("https://") }
            ?: throw IllegalStateException("请先填写正确的电脑服务地址")

    fun claimNextTask(platform: String, videoPath: String? = null): PublishingTask? {
        PublishingPlatform.require(platform)
        val deviceId = Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
        val body = JSONObject().put("deviceId", deviceId).put("platform", platform)
        if (!videoPath.isNullOrBlank()) body.put("videoPath", videoPath)
        val connection = open("/api/publishing/tasks/claim", "POST")
        connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        if (connection.responseCode == 204) return null
        requireSuccess(connection)
        return PublishingTask.fromJson(connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() })
    }

    fun downloadVideo(task: PublishingTask, target: File) {
        val connection = open("/api/publishing/tasks/${task.id}/video", "GET")
        requireSuccess(connection)
        connection.inputStream.use { input -> target.outputStream().use { output -> input.copyTo(output) } }
        if (target.length() <= 0) throw IllegalStateException("下载的视频为空")
    }

    fun updateTask(taskId: String, status: String, lastStep: String, lastError: String? = null) {
        val body = JSONObject().put("status", status).put("lastStep", lastStep)
        if (lastError != null) body.put("lastError", lastError)
        val connection = open("/api/publishing/tasks/$taskId", "PATCH")
        connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        requireSuccess(connection)
        connection.inputStream.close()
    }

    private fun open(path: String, method: String): HttpURLConnection =
        (URL(serverUrl + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 15_000
            readTimeout = 120_000
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Accept", "application/json")
            doOutput = method == "POST" || method == "PATCH"
        }

    private fun requireSuccess(connection: HttpURLConnection) {
        if (connection.responseCode in 200..299) return
        val message = connection.errorStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
        throw IllegalStateException("服务端返回 ${connection.responseCode}${message?.let { ": $it" } ?: ""}")
    }
}
