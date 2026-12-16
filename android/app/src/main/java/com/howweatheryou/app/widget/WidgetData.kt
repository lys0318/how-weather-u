package com.howweatheryou.app.widget

import android.content.Context
import org.json.JSONObject

object WidgetData {
    private const val PREFS = "hwy_widget"
    private const val KEY = "payload"

    data class Snapshot(
        val head: String,
        val city: String,
        val range: String,
        val message: String,
    )

    fun write(context: Context, json: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY, json).apply()
    }

    fun read(context: Context): Snapshot {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)
        if (raw.isNullOrBlank()) {
            return Snapshot(head = "🌤️", city = "", range = "", message = "앱을 열어 날씨를 불러오세요")
        }
        return try {
            val o = JSONObject(raw)
            Snapshot(
                head = o.optString("head", "🌤️"),
                city = o.optString("city", ""),
                range = o.optString("range", ""),
                message = o.optString("message", ""),
            )
        } catch (e: Exception) {
            Snapshot(head = "🌤️", city = "", range = "", message = "")
        }
    }
}
