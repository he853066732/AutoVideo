package com.local.mobileuploader

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.graphics.Rect
import android.os.Bundle
import android.os.SystemClock
import android.os.Handler
import android.os.Looper
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.security.SecureRandom

class UploaderAccessibilityService : AccessibilityService() {
    companion object {
        @Volatile var requestBilibiliProbe = false
        @Volatile var pendingBilibiliTitle: String? = null
        @Volatile var pendingBilibiliReprintSource: String? = null
        @Volatile var isConnected = false
    }

    private var lastActionAt = 0L
    private var actionRunning = false
    @Volatile private var publishingSyncRunning = false
    @Volatile private var submitSyncRunning = false
    private val random = SecureRandom()
    private var pageReadyAt = 0L
    private var lastWindowSignature = ""
    private val handler = Handler(Looper.getMainLooper())
    private val watchdog = object : Runnable {
        override fun run() {
            val root = rootInActiveWindow
            val task = AutomationStore.task(this@UploaderAccessibilityService)
            if (root != null && task != null && root.packageName?.toString() == PublishingPlatform.require(task.platform).packageName) {
                processRoot(root, null)
            } else if (root?.packageName?.toString() == "tv.danmaku.bili") {
                processRoot(root, null)
            }
            handler.postDelayed(this, 1_000)
        }
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        isConnected = true
        handler.removeCallbacks(watchdog)
        handler.post(watchdog)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val packageName = event?.packageName?.toString() ?: return
        val activePackage = AutomationStore.task(this)?.let { PublishingPlatform.require(it.platform).packageName }
        if (packageName != activePackage && packageName != "tv.danmaku.bili") return
        if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            scheduleRandomPageWait(packageName, event.className?.toString().orEmpty())
            val task = AutomationStore.task(this)
            if (packageName == "com.tencent.mm" && task?.platform == "wechat_channels") {
                val className = event.className?.toString().orEmpty()
                val delay = (pageReadyAt - SystemClock.elapsedRealtime()).coerceAtLeast(0L)
                handler.postDelayed({ processWechatWindowWithoutRoot(className) }, delay)
            }
        }
        val root = rootInActiveWindow ?: return
        processRoot(root, event.className?.toString())
    }

    private fun processRoot(root: AccessibilityNodeInfo, eventClassName: String?) {
        if (pageReadyAt == 0L) scheduleRandomPageWait(root.packageName?.toString().orEmpty(), eventClassName.orEmpty())
        if (SystemClock.elapsedRealtime() < pageReadyAt) return
        if (actionRunning || SystemClock.elapsedRealtime() - lastActionAt < 900) return

        pendingBilibiliTitle?.let { if (setTextById(root, "tv.danmaku.bili:id/et_title", it)) pendingBilibiliTitle = null }
        pendingBilibiliReprintSource?.let { if (setTextById(root, "tv.danmaku.bili:id/et_reprint_source", it)) pendingBilibiliReprintSource = null }

        val task = AutomationStore.task(this)
        if (task == null) {
            if (requestBilibiliProbe && clickPublishEntry(root)) requestBilibiliProbe = false
            return
        }
        if (containsVisibleAny(root, "验证码", "安全验证", "请先登录", "账号登录")) {
            pause(task, "${PublishingPlatform.require(task.platform).label}需要人工完成登录或安全验证")
            return
        }

        val submissionState = AutomationStore.submissionState(this, task)
        if (submissionState != null) {
            if (handlePostSubmitDialog(root, task)) return
            if (showsPublishSuccess(root, task) || showsPostSubmitLanding(root, task)) finishPublished(task)
            else if (containsVisibleAny(root, "发布失败", "上传失败", "内容审核不通过")) {
                pause(task, "${PublishingPlatform.require(task.platform).label}提交后返回异常，请人工确认，系统不会自动重投")
            } else if (AutomationStore.stage(this) != "awaiting_result") {
                AutomationStore.setStage(this, "awaiting_result")
                update(task, "waiting_for_confirmation", "已点击发布，正在确认结果；禁止自动重投")
            }
            return
        }

        // 关闭自动模式后，尚未提交的当前轮次必须立即停下；已提交任务仍由上面的分支确认结果。
        if (!AutomaticPublishingScheduler.isEnabled(this) && AutomationStore.stage(this) == "automatic_disabled") return

        if (task.platform != "bilibili") {
            processOtherPlatform(root, task, eventClassName)
            return
        }

        when {
            findById(root, "tv.danmaku.bili:id/poster_share_img") != null || containsAny(root, "分享稿件，让更多人看到") -> finishPublished(task)
            containsAny(root, "选择分区及话题") -> handleCategory(root, task)
            containsAny(root, "请选择符合您视频内容的创作声明（必选）") -> handleStatement(root, task)
            findById(root, "tv.danmaku.bili:id/et_title") != null -> handlePublishingForm(root, task)
            findById(root, "tv.danmaku.bili:id/tv_duration") != null && containsAny(root, "最近项目", "草稿箱") -> selectNewestVideo(root, task)
            findById(root, "tv.danmaku.bili:id/llPublish0") != null -> {
                val publish = findById(root, "tv.danmaku.bili:id/llPublish0") ?: return
                act("preview_publish") { clickNodeOrParent(publish) }
            }
            eventClassName?.contains("MaterialPreviewOfPlusActivity") == true -> tapRatio(0.85f, 0.965f, "preview_publish")
            clickPublishEntry(root) -> update(task, "preparing", "已打开 B站发布入口")
        }
    }

    private fun scheduleRandomPageWait(packageName: String, className: String) {
        val signature = "$packageName|$className"
        if (signature == lastWindowSignature) return
        lastWindowSignature = signature
        // 每次打开新窗口随机等待 1.2～3.4 秒，让动画、异步控件和弹层稳定。
        pageReadyAt = SystemClock.elapsedRealtime() + 1_200L + random.nextInt(2_201)
    }

    private fun showsPublishSuccess(root: AccessibilityNodeInfo, task: PublishingTask): Boolean = when (task.platform) {
        "bilibili" -> findById(root, "tv.danmaku.bili:id/poster_share_img") != null || containsAny(root, "分享稿件，让更多人看到", "发布成功")
        "douyin" -> containsAny(root, "发布成功", "作品已发布")
        "xiaohongshu" -> containsAny(root, "发布成功", "笔记发布成功")
        "wechat_channels" -> containsAny(root, "发表成功", "发布成功", "作品已发表")
        else -> false
    }

    private fun showsPostSubmitLanding(root: AccessibilityNodeInfo, task: PublishingTask): Boolean = when (task.platform) {
        // 抖音接受投稿后常只短暂显示成功提示，随后直接回首页。提交锁已存在时，
        // 同时看到这些首页导航项即可确认流程已离开发布器，不能再次投稿。
        "douyin" -> containsVisibleAny(root, "首页") && containsVisibleAny(root, "消息")
        else -> false
    }

    private fun handlePostSubmitDialog(root: AccessibilityNodeInfo, task: PublishingTask): Boolean {
        if (task.platform != "xiaohongshu" || !containsVisibleAny(root, "声明内容来源")) return false

        if (AutomationStore.lastAction(this) == "select_repost_declaration") {
            findClickableByExactText(root, listOf("确认并发布"))?.let {
                act("confirm_repost_declaration") { clickNodeOrParent(it) }
            }
        } else {
            findClickableByExactText(root, listOf("内容为转载"))?.let {
                act("select_repost_declaration") { clickNodeOrParent(it) }
            }
        }
        return true
    }

    private fun processOtherPlatform(root: AccessibilityNodeInfo, task: PublishingTask, eventClassName: String?) {
        val platform = PublishingPlatform.require(task.platform)
        val stage = AutomationStore.stage(this)
        if (stage == "submitted" && containsAny(root, "发布成功", "发表成功", "作品已发布", "发布完成")) {
            finishPublished(task)
            return
        }
        if (containsVisibleAny(root, "发布失败", "上传失败", "网络异常", "内容审核不通过")) {
            pause(task, "${platform.label}返回异常，请人工检查当前页面")
            return
        }

        if (stage == "submitted") return

        if (task.platform == "xiaohongshu" && containsAny(root, "申请获取您的相册内容位置信息")) {
            findClickableByExactText(root, listOf("取消"))?.let { act("decline_album_location") { clickNodeOrParent(it) } }
            return
        }

        val editTexts = findAllByClass(root, "android.widget.EditText")
            .filter { node ->
                node.isEnabled && if (task.platform == "xiaohongshu") {
                    Rect().also(node::getBoundsInScreen).isEmpty.not()
                } else node.isVisibleToUser
            }
        if (editTexts.isNotEmpty()) {
            if (fillPlatformFields(editTexts, task)) return
            val submitTexts = when (task.platform) {
                "xiaohongshu" -> listOf("发布笔记")
                "wechat_channels" -> listOf("发表", "发布")
                "douyin" -> listOf("发作品", "发布")
                else -> listOf("发布")
            }
            val submit = findClickableByExactText(root, submitTexts)
            if (submit != null && submit.isEnabled) {
                lockThenSubmit(task, submit, "${platform.label}发布前状态已锁定")
                return
            }
            val next = findClickableByExactText(root, listOf("下一步"))
            if (next != null) {
                act("form_next") { clickNodeOrParent(next) }
                return
            }
        }

        findClickableByExactText(root, listOf("下一步", "完成"))?.let {
            act("picker_next") { clickNodeOrParent(it) }
            return
        }

        if (containsAny(root, "最近项目", "最近", "相册", "所有照片", "选择视频")) {
            selectFirstVisibleMedia(root, task)
            return
        }

        when (task.platform) {
            "douyin" -> openDouyinPublisher(root, task)
            "xiaohongshu" -> openXiaohongshuPublisher(root, task)
            "wechat_channels" -> openWechatChannelsPublisher(root, task, eventClassName)
        }
    }

    private fun fillPlatformFields(fields: List<AccessibilityNodeInfo>, task: PublishingTask): Boolean {
        if (task.platform == "xiaohongshu") {
            val title = fields.firstOrNull { it.hintText?.toString()?.contains("标题") == true || it.text?.toString() == "添加标题" }
            if (title != null && title.text?.toString() != task.title.take(20)) {
                act("set_title") { setText(title, task.title.take(20)) }
                return true
            }
            val description = fields.firstOrNull { it.hintText?.toString()?.contains("描述") == true || it.text?.toString() == "添加作品描述" }
            val caption = captionFor(task, includeTitle = false)
            if (description != null && description.text?.toString() != caption) {
                act("set_description") { setText(description, caption) }
                return true
            }
            return false
        }
        val caption = captionFor(task, includeTitle = true)
        val target = fields.firstOrNull()
        if (target != null && target.text?.toString() != caption) {
            act("set_caption") { setText(target, caption) }
            return true
        }
        return false
    }

    private fun lockThenSubmit(task: PublishingTask, submit: AccessibilityNodeInfo, step: String) {
        if (submitSyncRunning || AutomationStore.submissionState(this, task) != null) return
        submitSyncRunning = true
        AutomationStore.setStage(this, "syncing_before_submit")
        Thread {
            try {
                PublishingApi(this).updateTask(task.id, "uploading", step)
                if (!AutomationStore.recordSubmitIntent(this, task)) throw IllegalStateException("无法持久化提交锁")
                handler.post {
                    val clicked = act("submitted") { clickNodeOrParent(submit) }
                    if (clicked) {
                        AutomationStore.markSubmitClicked(this, task)
                        AutomationStore.setStage(this, "awaiting_result")
                    } else pause(task, "发布按钮点击结果不确定，已锁定任务并停止重试")
                }
            } catch (_: Throwable) {
                AutomationStore.setStage(this, "waiting_for_confirmation")
                pause(task, "发布前无法连接服务器，已停止提交以防重复投稿")
            } finally {
                submitSyncRunning = false
            }
        }.start()
    }

    private fun openDouyinPublisher(root: AccessibilityNodeInfo, task: PublishingTask) {
        findClickableByExactText(root, listOf("相册", "上传"))?.let {
            act("open_album") { clickNodeOrParent(it) }
            return
        }
        findByDescription(root, "拍摄")?.let {
            act("open_publish") { clickNodeOrParent(it) }
            return
        }
        findByDescription(root, "道具")?.let {
            act("open_publish") { clickNodeOrParent(it) }
            update(task, "preparing", "已打开抖音发布入口")
            return
        }
    }

    private fun openXiaohongshuPublisher(root: AccessibilityNodeInfo, task: PublishingTask) {
        findClickableByExactText(root, listOf("从相册选择", "相册", "视频"))?.let {
            act("open_album") { clickNodeOrParent(it) }
            return
        }
        findByDescription(root, "发布")?.let {
            act("open_publish") { clickNodeOrParent(it) }
            return
        }
        // 小红书首页发布按钮有稳定的 contentDescription；其他页面不做坐标兜底，
        // 避免页面短暂未加载时误点编辑区。
    }

    private fun openWechatChannelsPublisher(root: AccessibilityNodeInfo, task: PublishingTask, eventClassName: String?) {
        if (containsVisibleAny(root, "腾讯新闻")) {
            act("leave_wechat_news") { performGlobalAction(GLOBAL_ACTION_BACK) }
            return
        }
        findClickableByExactText(root, listOf("从相册选择", "从手机相册选择", "发表视频"))?.let {
            act("open_album") { clickNodeOrParent(it) }
            return
        }
        findClickableByExactText(root, listOf("视频号"))?.let {
            act("open_channels") { clickNodeOrParent(it) }
            return
        }
        findClickableByExactText(root, listOf("发现"))?.let {
            act("open_discover") { clickNodeOrParent(it) }
            return
        }
        findByDescription(root, "发表")?.let {
            act("open_publish") { clickNodeOrParent(it) }
            return
        }
        findByDescription(root, "个人中心")?.let {
            act("open_profile") { clickNodeOrParent(it) }
            return
        }
        when {
            eventClassName?.contains("FinderPostRouterUI") == true ->
                tapRatio(0.085f, 0.94f, "wechat_open_album")
            eventClassName?.contains("FinderNewManagementUI") == true ||
                eventClassName?.contains("FinderSelfUI") == true ->
                tapRatio(0.265f, 0.735f, "wechat_open_video_publisher")
            eventClassName?.contains("FinderHomeAffinityUI") == true ->
                tapRatio(0.93f, 0.07f, "wechat_open_profile")
            eventClassName?.contains("LauncherUI") == true && AutomationStore.lastAction(this) == "wechat_open_discover" ->
                tapRatio(0.50f, 0.20f, "wechat_open_channels")
            eventClassName?.contains("LauncherUI") == true ->
                tapRatio(0.625f, 0.965f, "wechat_open_discover")
        }
        update(task, "preparing", "正在进入微信视频号发布入口")
    }

    private fun processWechatWindowWithoutRoot(className: String) {
        val task = AutomationStore.task(this) ?: return
        if (task.platform != "wechat_channels" || !AutomaticPublishingScheduler.isEnabled(this) ||
            AutomationStore.submissionState(this, task) != null) return
        when {
            className.contains("MovieComposingUI") && AutomationStore.lastAction(this) != "wechat_decline_subtitles" -> {
                if (tapRatio(0.61f, 0.835f, "wechat_decline_subtitles")) {
                    handler.postDelayed({ processWechatWindowWithoutRoot(className) }, 1_500L)
                }
            }
            className.contains("MovieComposingUI") ->
                tapRatio(0.88f, 0.94f, "wechat_finish_editing")
            className.contains("FinderPostRouterUI") ->
                tapRatio(0.085f, 0.94f, "wechat_open_album")
            className.contains("FinderNewManagementUI") || className.contains("FinderSelfUI") ->
                tapRatio(0.265f, 0.735f, "wechat_open_video_publisher")
            className.contains("FinderHomeAffinityUI") ->
                tapRatio(0.93f, 0.07f, "wechat_open_profile")
            className.contains("LauncherUI") && AutomationStore.lastAction(this) == "wechat_open_discover" ->
                tapRatio(0.50f, 0.20f, "wechat_open_channels")
            className.contains("LauncherUI") -> {
                if (tapRatio(0.625f, 0.965f, "wechat_open_discover")) {
                    handler.postDelayed({ processWechatWindowWithoutRoot(className) }, 2_500L)
                }
            }
        }
    }

    private fun captionFor(task: PublishingTask, includeTitle: Boolean): String {
        val tags = task.tags.distinct().take(if (task.platform == "xiaohongshu") 8 else 5)
            .joinToString(" ") { "#${it.removePrefix("#")}" }
        val description = task.description.trim().takeIf { it.isNotBlank() && it != task.title }
        val text = listOfNotNull(task.title.trim().takeIf { includeTitle }, description, tags.takeIf { it.isNotBlank() }).joinToString("\n")
        return text.take(when (task.platform) {
            "douyin" -> 1000
            "xiaohongshu" -> 1000
            "wechat_channels" -> 1500
            else -> 2000
        })
    }

    private fun selectFirstVisibleMedia(root: AccessibilityNodeInfo, task: PublishingTask) {
        val durations = findAll(root).filter {
            it.isVisibleToUser && it.text?.toString()?.matches(Regex("(?:\\d{1,2}:)?\\d{1,2}:\\d{2}")) == true
        }
        val candidate = durations.firstOrNull()?.parent
            ?: findAll(root).firstOrNull { it.isVisibleToUser && it.isClickable && it.className?.toString()?.contains("Image") == true }
            ?: return
        act("select_video") { clickNodeOrParent(candidate) }
        update(task, "preparing", "已选择刚下载的视频")
    }

    private fun clickPublishEntry(root: AccessibilityNodeInfo): Boolean {
        val entry = findByDescription(root, "发布内容")
            ?: root.findAccessibilityNodeInfosByViewId("tv.danmaku.bili:id/tab_text").firstOrNull { it.text?.toString() == "发布" }
        return entry != null && act("open_picker") { clickNodeOrParent(entry) }
    }

    private fun selectNewestVideo(root: AccessibilityNodeInfo, task: PublishingTask) {
        val duration = root.findAccessibilityNodeInfosByViewId("tv.danmaku.bili:id/tv_duration").firstOrNull() ?: return
        val bounds = android.graphics.Rect().also(duration::getBoundsInScreen)
        act("select_video") { tap(bounds.centerX().toFloat(), (bounds.top - bounds.width() * 0.45f).coerceAtLeast(520f)) }
        update(task, "preparing", "已选择刚下载的视频")
    }

    private fun handlePublishingForm(root: AccessibilityNodeInfo, task: PublishingTask) {
        val title = findById(root, "tv.danmaku.bili:id/et_title") ?: return
        if (title.text?.toString() != task.title) {
            act("set_title") { setText(title, task.title) }
            return
        }
        val metadata = root.findAccessibilityNodeInfosByViewId("tv.danmaku.bili:id/content").mapNotNull { it.text?.toString() }
        if (metadata.none { it.contains("丨") } || metadata.size < 2) {
            val category = findById(root, "tv.danmaku.bili:id/rv_type") ?: return
            act("open_category") { clickNodeOrParent(category) }
            return
        }
        val statement = findById(root, "tv.danmaku.bili:id/tv_publish_statement_hint")?.text?.toString()
        if (statement.isNullOrBlank()) {
            val layout = findById(root, "tv.danmaku.bili:id/layout_creating_statement") ?: return
            act("open_statement") { clickNodeOrParent(layout) }
            return
        }
        val checkbox = findById(root, "tv.danmaku.bili:id/cb_upper_convention")
        if (checkbox != null && !checkbox.isChecked) {
            act("accept_convention") { checkbox.performAction(AccessibilityNodeInfo.ACTION_CLICK) }
            return
        }
        val publish = findById(root, "tv.danmaku.bili:id/tv_upper_publish") ?: return
        if (AutomationStore.submissionState(this, task) == null && !submitSyncRunning) {
            submitSyncRunning = true
            AutomationStore.setStage(this, "syncing_before_submit")
            Thread {
                try {
                    // 必须先让服务端持久化“即将提交”，成功后才允许点击不可逆的发布按钮。
                    PublishingApi(this).updateTask(task.id, "uploading", "B站发布前状态已锁定")
                    if (!AutomationStore.recordSubmitIntent(this, task)) throw IllegalStateException("无法持久化提交锁")
                    handler.post {
                        val clicked = act("submitted") { publish.performAction(AccessibilityNodeInfo.ACTION_CLICK) }
                        if (clicked) {
                            AutomationStore.markSubmitClicked(this, task)
                            AutomationStore.setStage(this, "awaiting_result")
                        } else pause(task, "B站发布按钮点击结果不确定，已锁定任务并停止重试")
                    }
                } catch (_: Throwable) {
                    AutomationStore.setStage(this, "waiting_for_confirmation")
                    pause(task, "发布前无法连接服务器，已停止提交以防重复投稿")
                } finally {
                    submitSyncRunning = false
                }
            }.start()
        }
    }

    private fun handleCategory(root: AccessibilityNodeInfo, task: PublishingTask) {
        // B站话题标签不是必填项。不同版本的已选态节点不稳定，自动逐个匹配会反复
        // 点击同一个话题并卡在弹层，因此保留平台推荐的默认分区/话题并直接确认。
        val confirm = findById(root, "tv.danmaku.bili:id/upper_tv_confirm") ?: return
        act("category_confirm") { confirm.performAction(AccessibilityNodeInfo.ACTION_CLICK) }
        update(task, "preparing", "已确认 B站分区，跳过可选话题标签")
    }

    private fun handleStatement(root: AccessibilityNodeInfo, task: PublishingTask) {
        val source = task.sourceUrl
        if (source.isNullOrBlank()) {
            val noLabel = root.findAccessibilityNodeInfosByText("内容无需标注").firstOrNull() ?: return
            if (!hasCheckedRadio(root)) {
                act("statement_none") { clickNodeOrParent(noLabel) }
                return
            }
        } else {
            val sourceField = findById(root, "tv.danmaku.bili:id/et_reprint_source")
            if (sourceField == null) {
                val repost = root.findAccessibilityNodeInfosByText("内容为转载").firstOrNull() ?: return
                act("statement_repost") { clickNodeOrParent(repost) }
                return
            }
            if (sourceField.text?.toString() != source) {
                act("statement_source") { setText(sourceField, source) }
                return
            }
        }
        val confirm = findById(root, "tv.danmaku.bili:id/tv_setting_complete") ?: return
        act("statement_confirm") { confirm.performAction(AccessibilityNodeInfo.ACTION_CLICK) }
    }

    private fun hasCheckedRadio(root: AccessibilityNodeInfo): Boolean {
        if (root.className?.toString() == "android.widget.RadioButton" && root.isChecked) return true
        for (index in 0 until root.childCount) if (root.getChild(index)?.let(::hasCheckedRadio) == true) return true
        return false
    }

    private fun finishPublished(task: PublishingTask) {
        if (AutomationStore.stage(this) == "published" || publishingSyncRunning) return
        // 先在本地持久化不可逆的发布事实。服务端暂时不可达时只重试同步，绝不能
        // 清除任务后再次领取、再次投稿同一个视频。
        AutomationStore.setStage(this, "published_pending_sync")
        publishingSyncRunning = true
        Thread {
            val label = PublishingPlatform.require(task.platform).label
            try {
                PublishingApi(this).updateTask(task.id, "published", "${label}发布成功")
                AutomationStore.markSubmitConfirmed(this, task)
                AutomationStore.setStage(this, "published")
                val continueAutomatically = AutomationStore.isCycleRunning(this)
                handler.post {
                    dismissPublishSuccess(task)
                    AutomationStore.clearTask(this)
                    if (continueAutomatically) {
                        handler.postDelayed({ AutomaticPublishingScheduler.continueCycle(this) }, 1_000)
                    }
                }
            } catch (_: Throwable) {
                AutomationStore.setStage(this, "published_pending_sync")
                handler.postDelayed({ rootInActiveWindow?.let { finishPublished(task) } }, 5_000)
            } finally {
                publishingSyncRunning = false
            }
        }.start()
    }

    private fun dismissPublishSuccess(task: PublishingTask) {
        val root = rootInActiveWindow
        val closed = when (task.platform) {
            "bilibili" -> root?.let { findById(it, "tv.danmaku.bili:id/poster_share_cancel") }
                ?.let(::clickNodeOrParent) == true
            else -> false
        }
        if (!closed) performGlobalAction(GLOBAL_ACTION_BACK)
    }

    private fun pause(task: PublishingTask, reason: String) {
        if (AutomationStore.stage(this) == "paused") return
        AutomationStore.setStage(this, "paused")
        Thread { runCatching { PublishingApi(this).updateTask(task.id, "waiting_for_confirmation", reason) } }.start()
    }

    private fun update(task: PublishingTask, status: String, step: String) {
        Thread { runCatching { PublishingApi(this).updateTask(task.id, status, step) } }.start()
    }

    private fun containsAny(root: AccessibilityNodeInfo, vararg texts: String) = texts.any { root.findAccessibilityNodeInfosByText(it).isNotEmpty() }

    private fun containsVisibleAny(root: AccessibilityNodeInfo, vararg texts: String) =
        texts.any { text -> root.findAccessibilityNodeInfosByText(text).any { it.isVisibleToUser } }

    private fun findClickableByExactText(root: AccessibilityNodeInfo, texts: List<String>): AccessibilityNodeInfo? =
        texts.asSequence().flatMap { root.findAccessibilityNodeInfosByText(it).asSequence() }
            .firstOrNull { it.text?.toString() in texts && it.isVisibleToUser && (it.isClickable || it.parent?.isClickable == true) }

    private fun findAllByClass(root: AccessibilityNodeInfo, className: String) = findAll(root).filter { it.className?.toString() == className }

    private fun findAll(root: AccessibilityNodeInfo): List<AccessibilityNodeInfo> {
        val result = mutableListOf<AccessibilityNodeInfo>()
        fun visit(node: AccessibilityNodeInfo) {
            result += node
            for (index in 0 until node.childCount) node.getChild(index)?.let(::visit)
        }
        visit(root)
        return result
    }

    private fun setTextById(root: AccessibilityNodeInfo, id: String, value: String): Boolean =
        findById(root, id)?.let { act("set_text") { setText(it, value) } } ?: false

    private fun setText(node: AccessibilityNodeInfo, value: String): Boolean {
        val arguments = Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value) }
        return node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, arguments)
    }

    private fun findById(root: AccessibilityNodeInfo, id: String): AccessibilityNodeInfo? = root.findAccessibilityNodeInfosByViewId(id).firstOrNull()

    private fun findByDescription(node: AccessibilityNodeInfo, needle: String): AccessibilityNodeInfo? {
        if (node.contentDescription?.toString()?.contains(needle) == true) return node
        for (index in 0 until node.childCount) node.getChild(index)?.let { findByDescription(it, needle) }?.let { return it }
        return null
    }

    private fun clickNodeOrParent(source: AccessibilityNodeInfo): Boolean {
        var node: AccessibilityNodeInfo? = source
        repeat(5) {
            if (node?.isClickable == true) return node!!.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            node = node?.parent
        }
        return false
    }

    private fun tapRatio(x: Float, y: Float, label: String) = act(label) {
        tap(resources.displayMetrics.widthPixels * x, resources.displayMetrics.heightPixels * y)
    }

    private fun tap(x: Float, y: Float): Boolean {
        val path = Path().apply { moveTo(x, y) }
        return dispatchGesture(GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, 80)).build(), null, null)
    }

    private fun act(label: String, action: () -> Boolean): Boolean {
        if (actionRunning) return false
        actionRunning = true
        return try {
            val result = action()
            if (result) {
                lastActionAt = SystemClock.elapsedRealtime()
                AutomationStore.setLastAction(this, label)
            }
            result
        } finally {
            actionRunning = false
        }
    }

    override fun onInterrupt() = Unit

    override fun onDestroy() {
        isConnected = false
        handler.removeCallbacks(watchdog)
        super.onDestroy()
    }
}
