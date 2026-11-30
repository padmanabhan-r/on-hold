// Loads the demo assets from the APK once per process.
package site.hammerlimbo.onhold.demo

import android.content.Context
import site.hammerlimbo.onhold.core.DemoAssets

object AndroidDemoAssets {
    @Volatile
    private var loaded: DemoAssets? = null

    fun get(context: Context): DemoAssets =
        loaded ?: synchronized(this) {
            loaded ?: DemoAssets.load(context.applicationContext.assets::open).also { loaded = it }
        }
}
