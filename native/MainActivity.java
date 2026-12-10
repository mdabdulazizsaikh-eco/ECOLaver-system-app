package com.ecolaver.business;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(StorageAccessPlugin.class);
        registerPlugin(VoicePlugin.class);
        super.onCreate(savedInstanceState);
    }

    /* voice billing: phone's own speech-to-text box and text-to-speech */
    @CapacitorPlugin(name = "Voice")
    public static class VoicePlugin extends Plugin {
        private TextToSpeech tts;
        private boolean ready = false;

        @PluginMethod
        public void listen(PluginCall call) {
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("lang", "bn-IN"));
            i.putExtra(RecognizerIntent.EXTRA_PROMPT, "Name, number, items");
            i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 3000L);
            i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 3000L);
            try {
                startActivityForResult(call, i, "onSpeech");
            } catch (ActivityNotFoundException e) {
                call.reject("Voice typing is not available. Install or enable the Google app.");
            }
        }

        @ActivityCallback
        private void onSpeech(PluginCall call, ActivityResult result) {
            if (call == null) return;
            String text = "";
            if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                ArrayList<String> r = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                if (r != null && !r.isEmpty()) text = r.get(0);
            }
            JSObject o = new JSObject();
            o.put("text", text);
            call.resolve(o);
        }

        @PluginMethod
        public void speak(final PluginCall call) {
            if (tts != null && ready) {
                say(call);
                return;
            }
            tts = new TextToSpeech(getContext(), status -> {
                ready = status == TextToSpeech.SUCCESS;
                if (ready) say(call);
                else call.reject("Text-to-speech is not available on this phone");
            });
        }

        private void say(PluginCall call) {
            int ok = tts.setLanguage(Locale.forLanguageTag(call.getString("lang", "bn-IN")));
            if (ok == TextToSpeech.LANG_MISSING_DATA || ok == TextToSpeech.LANG_NOT_SUPPORTED) {
                call.reject("Bengali voice is missing. Add it in phone Settings > Text-to-speech.");
                return;
            }
            tts.speak(call.getString("text", ""), TextToSpeech.QUEUE_FLUSH, null, "thanks");
            call.resolve();
        }
    }
}
