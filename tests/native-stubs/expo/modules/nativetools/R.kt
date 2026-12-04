package expo.modules.nativetools

// Stand-in for the R class Android's build generates from the module's res/ folder, so the compile check can run.
object R {
  object layout { const val alarm_notification_small = 1; const val alarm_notification_big = 2 }
  object id {
    const val alarm_title = 1; const val alarm_body = 2; const val alarm_btn_snooze = 3
    const val alarm_btn_done = 4; const val alarm_btn_dar = 5; const val alarm_btn_remind = 6; const val alarm_btn_extra = 7
  }
}
