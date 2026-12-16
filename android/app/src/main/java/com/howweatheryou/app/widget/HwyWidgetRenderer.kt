package com.howweatheryou.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import com.howweatheryou.app.MainActivity
import com.howweatheryou.app.R

object HwyWidgetRenderer {

    fun updateAll(context: Context) {
        val mgr = AppWidgetManager.getInstance(context)
        renderProvider(context, mgr, HwyWidgetMediumProvider::class.java, R.layout.hwy_widget_medium, true)
        renderProvider(context, mgr, HwyWidgetSmallProvider::class.java, R.layout.hwy_widget_small, false)
    }

    private fun renderProvider(
        context: Context,
        mgr: AppWidgetManager,
        cls: Class<*>,
        layoutRes: Int,
        showMessage: Boolean,
    ) {
        val ids = mgr.getAppWidgetIds(ComponentName(context, cls))
        if (ids == null || ids.isEmpty()) return
        val data = WidgetData.read(context)
        for (id in ids) {
            val views = RemoteViews(context.packageName, layoutRes)
            views.setTextViewText(R.id.hwy_head, data.head)
            views.setTextViewText(R.id.hwy_city, data.city)
            views.setTextViewText(R.id.hwy_range, data.range)
            if (showMessage) views.setTextViewText(R.id.hwy_message, data.message)
            views.setOnClickPendingIntent(R.id.hwy_root, openAppIntent(context))
            mgr.updateAppWidget(id, views)
        }
    }

    private fun openAppIntent(context: Context): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return PendingIntent.getActivity(context, 0, intent, flags)
    }
}
