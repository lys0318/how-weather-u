package com.howweatheryou.app.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Build
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class WidgetBridge(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "WidgetBridge"

    // 표시 데이터 저장 후 즉시 위젯 갱신.
    @ReactMethod
    fun setData(json: String) {
        WidgetData.write(reactContext, json)
        HwyWidgetRenderer.updateAll(reactContext)
    }

    // 홈 화면에 추가된 위젯이 하나라도 있는지 (백그라운드 갱신 등록 판단용).
    @ReactMethod
    fun hasWidgets(promise: Promise) {
        try {
            val mgr = AppWidgetManager.getInstance(reactContext)
            val medium = mgr.getAppWidgetIds(ComponentName(reactContext, HwyWidgetMediumProvider::class.java))
            val small = mgr.getAppWidgetIds(ComponentName(reactContext, HwyWidgetSmallProvider::class.java))
            promise.resolve(medium.isNotEmpty() || small.isNotEmpty())
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    // 인앱 위젯 추가 요청. 지원되면 "ok", 아니면 "unsupported".
    @ReactMethod
    fun requestPin(size: String, promise: Promise) {
        try {
            val mgr = AppWidgetManager.getInstance(reactContext)
            if (Build.VERSION.SDK_INT < 26 || !mgr.isRequestPinAppWidgetSupported) {
                promise.resolve("unsupported")
                return
            }
            val cls = if (size == "small") HwyWidgetSmallProvider::class.java
                      else HwyWidgetMediumProvider::class.java
            val ok = mgr.requestPinAppWidget(ComponentName(reactContext, cls), null, null)
            promise.resolve(if (ok) "ok" else "unsupported")
        } catch (e: Exception) {
            promise.reject("PIN_ERROR", e)
        }
    }
}
