plugins {
    id("com.android.application")
}

android {
    namespace = "com.local.mobileuploader"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.local.mobileuploader"
        minSdk = 29
        targetSdk = 36
        versionCode = 26
        versionName = "0.5.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
}
