package expo.modules.nativetools

import android.content.Context
import java.util.Locale

/**
 * The words on the full-screen alarm in the app's language (English, Telugu or Hindi). The app writes its language here
 * whenever it starts or the language is changed (setUiLanguage); until then, and for any word not listed, English is shown.
 * Placeholders like {n} are filled in by say().
 */
object AlarmWords {
  private const val PREFS = "mpt_ui"
  private const val KEY = "language"

  fun setLanguage(ctx: Context, lang: String) {
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, if (lang == "te" || lang == "hi") lang else "en").apply()
  }

  fun language(ctx: Context): String = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "en") ?: "en"

  /** For dates on the screen ("Thursday, 30 October" in the app's language). */
  fun locale(ctx: Context): Locale = when (language(ctx)) { "te" -> Locale("te", "IN"); "hi" -> Locale("hi", "IN"); else -> Locale.getDefault() }

  // English -> [Telugu, Hindi]
  private val WORDS: Map<String, Array<String>> = mapOf(
    "Done" to arrayOf("పూర్తయింది", "हो गया"),
    "Snooze {n} minutes" to arrayOf("{n} నిమిషాల తర్వాత మళ్లీ", "{n} मिनट बाद फिर से"),
    "Open app" to arrayOf("యాప్ తెరువు", "ऐप खोलें"),
    "Task due" to arrayOf("పని సమయం", "काम का समय"),
    "Alarm sound off. Tap Snooze or Done." to arrayOf("అలారం శబ్దం ఆగింది. 'మళ్లీ' లేదా 'పూర్తయింది' నొక్కండి.", "अलार्म की आवाज़ बंद. 'फिर से' या 'हो गया' दबाएँ."),
    "I am up" to arrayOf("లేచాను", "उठ गया"),
    "I walked" to arrayOf("నడిచాను", "चल लिया"),
    "Skip" to arrayOf("వదిలేయి", "छोड़ें"),
    "Skip today's reminder" to arrayOf("ఈరోజు గుర్తు వదిలేయి", "आज का रिमाइंडर छोड़ें"),
    "Skip until tomorrow" to arrayOf("రేపటి వరకు వదిలేయి", "कल तक छोड़ें"),
    "Reminder only" to arrayOf("గుర్తు మాత్రమే", "सिर्फ़ रिमाइंडर"),
    "Stop… (days / minutes)" to arrayOf("ఆపు… (రోజులు / నిమిషాలు)", "रोकें… (दिन / मिनट)"),
    "I'm drinking · keep quiet for" to arrayOf("తాగుతున్నాను · ఇంతసేపు నిశ్శబ్దం", "पी रहा हूँ · इतनी देर शांत"),
    "{n} s" to arrayOf("{n} సె", "{n} से"),
    "{n} min" to arrayOf("{n} ని", "{n} मि"),
    "Drinking… {n}s" to arrayOf("తాగుతున్నారు… {n} సె", "पी रहे हैं… {n} से"),
    "Drinking… {m}:{s}" to arrayOf("తాగుతున్నారు… {m}:{s}", "पी रहे हैं… {m}:{s}"),
    "How much did you drink? The alarm rings again when the time is up." to arrayOf("ఎంత తాగారు? సమయం అయ్యాక అలారం మళ్లీ మోగుతుంది.", "कितना पिया? समय पूरा होने पर अलार्म फिर बजेगा."),
    "How much did you drink?" to arrayOf("ఎంత తాగారు?", "कितना पिया?"),
    "Other amount…" to arrayOf("వేరే మొత్తం…", "दूसरी मात्रा…"),
    "Ring again now" to arrayOf("ఇప్పుడే మళ్లీ మోగించు", "अभी फिर बजाएँ"),
    "ml, for example 330" to arrayOf("ml, ఉదా. 330", "ml, जैसे 330"),
    "Add" to arrayOf("జోడించు", "जोड़ें"),
    "Cancel" to arrayOf("రద్దు", "रद्द करें"),
    "Days" to arrayOf("రోజులు", "दिन"),
    "Minutes" to arrayOf("నిమిషాలు", "मिनट"),
    "Choose how long." to arrayOf("ఎంతసేపో ఎంచుకోండి.", "कितनी देर, चुनें."),
    "Stops for {d} day(s) {h} h {m} min, then starts again by itself." to arrayOf("{d} రోజులు {h} గం {m} ని ఆగి, తర్వాత తనంతట తానే మొదలవుతుంది.", "{d} दिन {h} घं {m} मि रुककर अपने आप फिर शुरू होगा."),
    "1 hour" to arrayOf("1 గంట", "1 घंटा"),
    "1 day" to arrayOf("1 రోజు", "1 दिन"),
    "3 days" to arrayOf("3 రోజులు", "3 दिन"),
    "1 week" to arrayOf("1 వారం", "1 हफ़्ता"),
    "Move…" to arrayOf("మార్చు…", "आगे करें…"),
    "Snooze" to arrayOf("స్నూజ్", "स्नूज़"),
    "Move" to arrayOf("మార్చు", "आगे करें"),
    "Snooze {n} minutes. Hold Snooze to choose another length." to arrayOf("{n} నిమిషాలు స్నూజ్. వేరే సమయం కోసం స్నూజ్ నొక్కి ఉంచండి.", "{n} मिनट स्नूज़। दूसरी अवधि के लिए स्नूज़ दबाए रखें।"),
    "Snooze…" to arrayOf("స్నూజ్…", "स्नूज़…"),
    "Snooze for…" to arrayOf("ఎంతసేపు స్నూజ్…", "कितनी देर स्नूज़…"),
    "{n} minutes" to arrayOf("{n} నిమిషాలు", "{n} मिनट"),
    "{n} hours" to arrayOf("{n} గంటలు", "{n} घंटे"),
    "This evening (6 pm)" to arrayOf("ఈ సాయంత్రం (6 గంటలకు)", "आज शाम (6 बजे)"),
    "Tomorrow morning (8 am)" to arrayOf("రేపు ఉదయం (8 గంటలకు)", "कल सुबह (8 बजे)"),
    "Pick a time in the future" to arrayOf("భవిష్యత్తు సమయాన్ని ఎంచుకోండి", "आगे का समय चुनें"),
    "Pick a time within a year" to arrayOf("ఒక సంవత్సరంలోపు సమయాన్ని ఎంచుకోండి", "एक साल के भीतर का समय चुनें"),
    "Stop this to-do" to arrayOf("ఈ పనిని ఆపు", "यह टू-डू रोकें"),
    "Stop" to arrayOf("ఆపు", "रोकें"),
    "Until I turn it on" to arrayOf("నేను ఆన్ చేసే వరకు", "जब तक मैं चालू न करूँ"),
    // The call-style ringing screen: the tool line at the top, the ring, the answers and the stack of alarms.
    "Alarm" to arrayOf("అలారం", "अलार्म"),
    "Water" to arrayOf("నీళ్లు", "पानी"),
    "Timer" to arrayOf("టైమర్", "टाइमर"),
    "Medicine" to arrayOf("మందులు", "दवा"),
    "To-Do" to arrayOf("చేయాల్సిన పని", "टू-डू"),
    "Note" to arrayOf("నోట్", "नोट"),
    "Event" to arrayOf("ఈవెంట్", "इवेंट"),
    "Work" to arrayOf("ఆఫీసు పని", "काम"),
    "Sitting" to arrayOf("కూర్చోవడం", "बैठना"),
    "Walk" to arrayOf("నడక", "सैर"),
    "Milk" to arrayOf("పాలు", "दूध"),
    "Bills" to arrayOf("బిల్లులు", "बिल"),
    "Reminder" to arrayOf("గుర్తు", "रिमाइंडर"),
    "Low priority" to arrayOf("తక్కువ ప్రాధాన్యం", "कम प्राथमिकता"),
    "High priority" to arrayOf("ఎక్కువ ప్రాధాన్యం", "ज़्यादा प्राथमिकता"),
    "Critical" to arrayOf("అత్యవసరం", "बहुत ज़रूरी"),
    "Ringing {t}" to arrayOf("మోగుతోంది {t}", "बज रहा है {t}"),
    "Ignored once · {m} min missed" to arrayOf("ఒకసారి పట్టించుకోలేదు · {m} ని ఆలస్యం", "एक बार अनदेखा · {m} मि छूटे"),
    "Ignored {n} times · {m} min missed" to arrayOf("{n} సార్లు పట్టించుకోలేదు · {m} ని ఆలస్యం", "{n} बार अनदेखा · {m} मि छूटे"),
    // The iOS-style ringing screen: the list under the two big answers, the Snooze… action sheet and the date and time sheet.
    "Move to another day" to arrayOf("మరో రోజుకు మార్చు", "दूसरे दिन पर ले जाएँ"),
    "Stop sound" to arrayOf("శబ్దం ఆపు", "आवाज़ बंद करें"),
    "Pick date and time…" to arrayOf("తేదీ, సమయం ఎంచుకోండి…", "तारीख़ और समय चुनें…"),
    "Snooze until" to arrayOf("ఎప్పటివరకు స్నూజ్", "कब तक स्नूज़"),
    "Rings again" to arrayOf("మళ్లీ మోగే సమయం", "फिर बजेगा"),
    "+1 day" to arrayOf("+1 రోజు", "+1 दिन"),
    "Next Monday" to arrayOf("వచ్చే సోమవారం", "अगला सोमवार"),
    "Evening" to arrayOf("సాయంత్రం", "शाम"),
    // The round symbol buttons, "To notification" and "Repeat".
    "Snooze to date" to arrayOf("తేదీకి స్నూజ్", "तारीख़ तक स्नूज़"),
    "To notification" to arrayOf("నోటిఫికేషన్‌కి", "नोटिफ़िकेशन में"),
    "Change to notification" to arrayOf("నోటిఫికేషన్‌గా మార్చు", "नोटिफ़िकेशन में बदलें"),
    "Change “{t}” to a notification?" to arrayOf("“{t}” ను నోటిఫికేషన్‌గా మార్చాలా?", "“{t}” को नोटिफ़िकेशन में बदलें?"),
    "It will no longer ring. You get a normal notification at the same time, and it keeps repeating the same way." to arrayOf("ఇది ఇక మోగదు. అదే సమయానికి మామూలు నోటిఫికేషన్ వస్తుంది, అదే విధంగా రిపీట్ అవుతుంది.", "यह अब नहीं बजेगा। उसी समय सामान्य नोटिफ़िकेशन आएगा और पहले की तरह दोहराता रहेगा।"),
    "Keep as alarm" to arrayOf("అలారంగానే ఉంచు", "अलार्म ही रहने दें"),
    "Repeat" to arrayOf("రిపీట్", "दोहराएँ"),
    "Repeat this alarm" to arrayOf("ఈ అలారం రిపీట్", "यह अलार्म दोहराएँ"),
    "Repeat this to-do" to arrayOf("ఈ పని రిపీట్", "यह काम दोहराएँ"),
    "Never" to arrayOf("ఎప్పుడూ కాదు", "कभी नहीं"),
    "Every day" to arrayOf("ప్రతిరోజూ", "हर दिन"),
    "Weekdays (Mon to Fri)" to arrayOf("వారపు రోజులు (సోమ నుండి శుక్ర)", "कार्यदिवस (सोम से शुक्र)"),
    "Every week on {d}" to arrayOf("ప్రతి వారం {d}", "हर हफ़्ते {d}"),
    "Every month on day {n}" to arrayOf("ప్రతి నెల {n}వ తేదీ", "हर महीने {n} तारीख़"),
    "Choose days…" to arrayOf("రోజులు ఎంచుకోండి…", "दिन चुनें…"),
    "Choose at least one day." to arrayOf("కనీసం ఒక రోజు ఎంచుకోండి.", "कम से कम एक दिन चुनें।"),
    "Skip today" to arrayOf("ఈరోజు వదిలేయి", "आज छोड़ें"),
    "{n} alarms ringing" to arrayOf("{n} అలారాలు మోగుతున్నాయి", "{n} अलार्म बज रहे हैं"),
  )

  /** The word in the app's language, with each {key} replaced: say(ctx, "Snooze {n} minutes", "n" to 10). */
  fun say(ctx: Context, en: String, vararg values: Pair<String, Any>): String {
    val lang = language(ctx)
    var out = WORDS[en]?.let { if (lang == "te") it[0] else if (lang == "hi") it[1] else null } ?: en
    for ((k, v) in values) out = out.replace("{$k}", v.toString())
    return out
  }
}
