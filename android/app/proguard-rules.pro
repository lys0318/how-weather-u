# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# Add any project specific keep options here:

# 앱 자체 코드(위젯·네이티브 브리지)는 그대로 둔다 — manifest/RN이 이름으로 찾는 클래스라 깨지면 크래시
-keep class com.howweatheryou.app.** { *; }
# Sentry 스택 추적에 원래 줄 번호가 남도록
-keepattributes SourceFile,LineNumberTable
# expo가 이름으로 불러오는 백그라운드(헤드리스) 실행기 — 생성자에만 @DoNotStrip이 있어 라이브러리 규칙으로는 클래스째 지워진다.
# 지워지면 앱이 꺼져 있을 때 위젯·알림 갱신(expo-task-manager)이 동작하지 않는다.
-keep class expo.modules.adapters.react.apploader.** { *; }
# 자바 직렬화가 리플렉션으로 부르는 메서드는 지우지 않는다 (지워지면 expo 알림 예약이 전부 실패했다)
-keepclassmembers class * implements java.io.Serializable {
    static final long serialVersionUID;
    private static final java.io.ObjectStreamField[] serialPersistentFields;
    private void writeObject(java.io.ObjectOutputStream);
    private void readObject(java.io.ObjectInputStream);
    java.lang.Object writeReplace();
    java.lang.Object readResolve();
}
# 예약 알림은 기기에 직렬화돼 저장된다 — 이전 버전이 저장한 알림을 업데이트 후에도 읽으려면 클래스·필드 이름이 그대로여야 한다
-keep class expo.modules.notifications.** { *; }
