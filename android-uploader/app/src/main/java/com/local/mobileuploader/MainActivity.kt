package com.local.mobileuploader

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.os.Build
import android.Manifest
import android.provider.Settings
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import android.widget.Switch
import android.widget.ScrollView

private fun Activity.isUploaderAccessibilityEnabled(): Boolean {
    val enabled = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
    return enabled.contains("com.local.mobileuploader/com.local.mobileuploader.UploaderAccessibilityService")
        && UploaderAccessibilityService.isConnected
}

class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val padding = (24 * resources.displayMetrics.density).toInt()
        val preferences = getSharedPreferences("uploader", MODE_PRIVATE)

        val title = TextView(this).apply {
            text = "自动上传助手"
            textSize = 26f
            setTextColor(Color.BLACK)
        }
        val explanation = TextView(this).apply {
            text = "从电脑领取任务后自动下载视频并发布到 B站、抖音、小红书或微信视频号。遇到登录、验证码或页面异常会暂停。"
            textSize = 16f
            setPadding(0, padding / 2, 0, padding)
        }
        val serverUrl = EditText(this).apply {
            hint = "电脑服务地址，例如 http://192.168.1.10:3000"
            setText(preferences.getString("server_url", ""))
            inputType = android.text.InputType.TYPE_TEXT_VARIATION_URI
        }
        val save = Button(this).apply {
            text = "保存连接地址"
            setOnClickListener {
                preferences.edit().putString("server_url", serverUrl.text.toString().trimEnd('/')).apply()
                Toast.makeText(this@MainActivity, "已保存", Toast.LENGTH_SHORT).show()
            }
        }
        val accessibility = Button(this).apply {
            text = "开启无障碍服务"
            setOnClickListener { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
        }
        val backgroundPermission = Button(this).apply {
            text = "设置小米后台启动权限"
            setOnClickListener {
                Toast.makeText(
                    this@MainActivity,
                    "请允许“自启动”和“后台弹出界面”，否则平台切换会被系统拦截",
                    Toast.LENGTH_LONG
                ).show()
                MiuiPermissionHelper.openAppPermissions(this@MainActivity)
            }
        }
        val automaticStatus = TextView(this).apply {
            textSize = 15f
            setPadding(0, padding / 2, 0, padding / 2)
        }
        val automatic = Switch(this).apply {
            text = "自动领取并发布（每小时运行一轮）"
            isChecked = AutomaticPublishingScheduler.isEnabled(this@MainActivity)
            automaticStatus.text = if (isChecked) "自动模式已开启：每轮依次尝试四个平台" else "自动模式未开启"
            setOnCheckedChangeListener { _, enabled ->
                if (enabled) {
                    val url = serverUrl.text.toString().trimEnd('/')
                    if (!isUploaderAccessibilityEnabled()) {
                        isChecked = false
                        automaticStatus.text = "无障碍服务未实际连接，请在设置中关闭后重新开启"
                        Toast.makeText(this@MainActivity, "无障碍服务未实际连接，请关闭后重新开启", Toast.LENGTH_LONG).show()
                        startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                        return@setOnCheckedChangeListener
                    }
                    if (!url.startsWith("http://") && !url.startsWith("https://")) {
                        isChecked = false
                        Toast.makeText(this@MainActivity, "请先填写并保存电脑服务地址", Toast.LENGTH_LONG).show()
                        return@setOnCheckedChangeListener
                    }
                    preferences.edit().putString("server_url", url).apply()
                    if (!AutomaticPublishingScheduler.setEnabled(this@MainActivity, true)) {
                        isChecked = false
                        automaticStatus.text = "自动模式开启失败，请检查系统后台权限"
                        Toast.makeText(this@MainActivity, "系统未能注册自动任务", Toast.LENGTH_LONG).show()
                        return@setOnCheckedChangeListener
                    }
                    AutomaticPublishingScheduler.startCycle(this@MainActivity)
                    automaticStatus.text = "自动模式已开启：现在运行一轮，之后每小时运行"
                } else {
                    if (AutomationStore.task(this@MainActivity) != null &&
                        AutomationStore.submissionState(this@MainActivity, AutomationStore.task(this@MainActivity)!!) == null
                    ) {
                        AutomationStore.setStage(this@MainActivity, "automatic_disabled")
                    }
                    AutomaticPublishingScheduler.setEnabled(this@MainActivity, false)
                    automaticStatus.text = "自动模式已关闭：不会再领取或继续未提交的平台"
                }
            }
        }
        val stopAutomatic = Button(this).apply {
            text = "立即关闭自动领取并发布"
            setOnClickListener {
                val task = AutomationStore.task(this@MainActivity)
                if (task != null && AutomationStore.submissionState(this@MainActivity, task) == null) {
                    AutomationStore.setStage(this@MainActivity, "automatic_disabled")
                }
                AutomaticPublishingScheduler.setEnabled(this@MainActivity, false)
                automatic.isChecked = false
                automaticStatus.text = "自动模式已关闭：不会再领取或继续未提交的平台"
                Toast.makeText(this@MainActivity, "自动领取并发布已关闭", Toast.LENGTH_SHORT).show()
            }
        }
        fun publishingButton(platform: PublishingPlatform) = Button(this).apply {
            text = "领取并发布下一条${platform.label}任务"
            setOnClickListener {
                if (!isUploaderAccessibilityEnabled()) {
                    Toast.makeText(this@MainActivity, "无障碍服务未实际连接，请在设置中关闭后重新开启", Toast.LENGTH_LONG).show()
                    startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                    return@setOnClickListener
                }
                val url = serverUrl.text.toString().trimEnd('/')
                if (!url.startsWith("http://") && !url.startsWith("https://")) {
                    Toast.makeText(this@MainActivity, "请先填写并保存电脑服务地址", Toast.LENGTH_LONG).show()
                    return@setOnClickListener
                }
                preferences.edit().putString("server_url", url).apply()
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 100)
                }
                startForegroundService(Intent(this@MainActivity, UploaderWorkerService::class.java)
                    .setAction(UploaderWorkerService.ACTION_RUN_ONCE)
                    .putExtra(UploaderWorkerService.EXTRA_PLATFORM, platform.id))
                Toast.makeText(this@MainActivity, "已开始领取${platform.label}任务", Toast.LENGTH_SHORT).show()
            }
        }
        val testBilibili = Button(this).apply {
            text = "测试打开 B站发布入口"
            setOnClickListener {
                UploaderAccessibilityService.requestBilibiliProbe = true
                packageManager.getLaunchIntentForPackage("tv.danmaku.bili")?.let(::startActivity)
                    ?: Toast.makeText(this@MainActivity, "未安装 B站", Toast.LENGTH_SHORT).show()
            }
        }

        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(padding, padding * 2, padding, padding)
            addView(title)
            addView(explanation)
            addView(serverUrl, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
            addView(save)
            addView(accessibility)
            addView(backgroundPermission)
            addView(automatic)
            addView(stopAutomatic)
            addView(automaticStatus)
            PublishingPlatform.ALL.forEach { addView(publishingButton(it)) }
            addView(testBilibili)
        }
        setContentView(ScrollView(this).apply { addView(content) })
        if (AutomaticPublishingScheduler.isEnabled(this)) {
            val restored = runCatching { AutomaticPublishingScheduler.schedule(this) }.isSuccess
            if (!restored) {
                AutomaticPublishingScheduler.setEnabled(this, false)
                automatic.isChecked = false
                automaticStatus.text = "自动模式恢复失败，请重新开启"
            } else if (AutomationStore.task(this) != null && AutomationStore.stage(this) == "automatic_disabled") {
                AutomaticPublishingScheduler.startCycle(this)
                automaticStatus.text = "自动模式已恢复：正在继续未完成任务"
            }
        }
    }
}
