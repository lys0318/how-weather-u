package com.howweatheryou.app.widget

import android.view.View
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class WidgetPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(WidgetBridge(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<View, *>> =
        emptyList()
}
