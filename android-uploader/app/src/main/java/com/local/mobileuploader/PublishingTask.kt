package com.local.mobileuploader

import org.json.JSONObject

data class PublishingTask(
    val id: String,
    val platform: String,
    val videoPath: String,
    val title: String,
    val description: String,
    val sourceUrl: String?,
    val tags: List<String>,
    val status: String,
) {
    fun toJson(): String = JSONObject()
        .put("id", id)
        .put("platform", platform)
        .put("videoPath", videoPath)
        .put("title", title)
        .put("description", description)
        .put("sourceUrl", sourceUrl)
        .put("tags", org.json.JSONArray(tags))
        .put("status", status)
        .toString()

    companion object {
        fun fromJson(json: String): PublishingTask {
            val value = JSONObject(json)
            return PublishingTask(
                id = value.getString("id"),
                platform = value.getString("platform"),
                videoPath = value.getString("videoPath"),
                title = value.getString("title"),
                description = value.optString("description"),
                sourceUrl = value.optString("sourceUrl").takeIf { it.isNotBlank() && it != "null" },
                tags = value.optJSONArray("tags")?.let { array ->
                    (0 until array.length()).map { array.getString(it) }
                } ?: emptyList(),
                status = value.optString("status", "claimed"),
            )
        }
    }
}
