// Shape copied from expo-modules-core 57 events/OnActivityResultPayload.kt.
package expo.modules.kotlin.events
import android.content.Intent

data class OnActivityResultPayload(val requestCode: Int, val resultCode: Int, val data: Intent?)
