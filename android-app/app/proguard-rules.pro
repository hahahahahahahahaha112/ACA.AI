# ACA.AI v2.3.0 R8 / ProGuard rules
-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod
-keepclassmembers class com.ltfgroup.acaai.model.** { *; }
-keepclassmembers class com.ltfgroup.acaai.data.** { *; }
-keep,allowobfuscation,allowshrinking class kotlinx.serialization.json.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**
