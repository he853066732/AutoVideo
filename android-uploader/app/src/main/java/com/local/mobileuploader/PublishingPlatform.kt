package com.local.mobileuploader

data class PublishingPlatform(
    val id: String,
    val label: String,
    val packageName: String,
) {
    companion object {
        val ALL = listOf(
            PublishingPlatform("bilibili", "B站", "tv.danmaku.bili"),
            PublishingPlatform("douyin", "抖音", "com.ss.android.ugc.aweme"),
            PublishingPlatform("xiaohongshu", "小红书", "com.xingin.xhs"),
            PublishingPlatform("wechat_channels", "微信视频号", "com.tencent.mm"),
        )

        fun require(id: String): PublishingPlatform = ALL.firstOrNull { it.id == id }
            ?: throw IllegalArgumentException("不支持的发布平台：$id")
    }
}
