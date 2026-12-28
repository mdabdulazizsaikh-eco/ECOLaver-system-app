package com.ecolaver.business;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.SpeechRecognizer;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(StorageAccessPlugin.class);
        registerPlugin(VoicePlugin.class);
        registerPlugin(BiometricPlugin.class);
        registerPlugin(ScannerPlugin.class);
        super.onCreate(savedInstanceState);
    }

    /* QR scanner: Google's own scanner screen (needs no camera permission). It returns the text of the QR. */
    @CapacitorPlugin(name = "Scanner")
    public static class ScannerPlugin extends Plugin {
        @PluginMethod
        public void scanCode(final PluginCall call) {
            try {
                Class<?> scanning = Class.forName("com.google.android.gms.codescanner.GmsBarcodeScanning");
                Class<?> scannerI = Class.forName("com.google.android.gms.codescanner.GmsBarcodeScanner");
                Object client = null;
                try {
                    Class<?> ob = Class.forName("com.google.android.gms.codescanner.GmsBarcodeScannerOptions$Builder");
                    Object bld = ob.getConstructor().newInstance();
                    String[] opt = new String[]{"enableAutoZoom", "allowManualInput"};
                    for (String mn : opt) {
                        try { bld = ob.getMethod(mn).invoke(bld); } catch (Throwable ignore) { }
                    }
                    Object built = ob.getMethod("build").invoke(bld);
                    client = scanning.getMethod("getClient", Context.class, built.getClass()).invoke(null, getActivity(), built);
                } catch (Throwable ignore) { client = null; }
                if (client == null) client = scanning.getMethod("getClient", Context.class).invoke(null, getActivity());
                Object task = scannerI.getMethod("startScan").invoke(client);
                Class<?> taskC = Class.forName("com.google.android.gms.tasks.Task");
                Class<?> okL = Class.forName("com.google.android.gms.tasks.OnSuccessListener");
                Class<?> cancelL = Class.forName("com.google.android.gms.tasks.OnCanceledListener");
                Class<?> failL = Class.forName("com.google.android.gms.tasks.OnFailureListener");
                final Class<?> barcodeC = Class.forName("com.google.mlkit.vision.barcode.common.Barcode");
                Object ok = java.lang.reflect.Proxy.newProxyInstance(okL.getClassLoader(), new Class<?>[]{okL}, (proxy, m, a) -> {
                    if (m.getName().equals("onSuccess")) {
                        try {
                            Object v = barcodeC.getMethod("getRawValue").invoke(a[0]);
                            JSObject o = new JSObject();
                            o.put("value", v == null ? "" : String.valueOf(v));
                            call.resolve(o);
                        } catch (Exception e) {
                            call.reject(String.valueOf(e.getMessage()));
                        }
                    }
                    return null;
                });
                Object cancel = java.lang.reflect.Proxy.newProxyInstance(cancelL.getClassLoader(), new Class<?>[]{cancelL}, (proxy, m, a) -> {
                    if (m.getName().equals("onCanceled")) call.reject("cancel");
                    return null;
                });
                Object fail = java.lang.reflect.Proxy.newProxyInstance(failL.getClassLoader(), new Class<?>[]{failL}, (proxy, m, a) -> {
                    if (m.getName().equals("onFailure")) call.reject(String.valueOf(a[0]));
                    return null;
                });
                taskC.getMethod("addOnSuccessListener", okL).invoke(task, ok);
                taskC.getMethod("addOnCanceledListener", cancelL).invoke(task, cancel);
                taskC.getMethod("addOnFailureListener", failL).invoke(task, fail);
            } catch (Throwable e) {
                call.reject("scanner not available: " + e);
            }
        }
    }

    /* fingerprint: the phone's own fingerprint screen. It only answers yes or no; the app keeps its PIN as the other way in. */
    @CapacitorPlugin(name = "Biometric")
    public static class BiometricPlugin extends Plugin {
        private CancellationSignal cancel;

        @PluginMethod
        public void available(PluginCall call) {
            boolean ok = false;
            try {
                if (Build.VERSION.SDK_INT >= 30) {
                    BiometricManager bm = getContext().getSystemService(BiometricManager.class);
                    ok = bm != null && bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS;
                }
            } catch (Exception e) {
                ok = false;
            }
            JSObject o = new JSObject();
            o.put("ok", ok);
            call.resolve(o);
        }

        @PluginMethod
        public void verify(final PluginCall call) {
            if (Build.VERSION.SDK_INT < 30) {
                call.reject("Fingerprint is not supported on this phone");
                return;
            }
            final String title = call.getString("title", "আঙুলের ছাপ দাও");
            final String sub = call.getString("sub", "");
            final String neg = call.getString("neg", "PIN দিয়ে খোলো");
            getActivity().runOnUiThread(() -> {
                try {
                    if (cancel != null) cancel.cancel();
                    cancel = new CancellationSignal();
                    final boolean[] done = { false };
                    BiometricPrompt.Builder b = new BiometricPrompt.Builder(getContext())
                            .setTitle(title)
                            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                            .setNegativeButton(neg, getContext().getMainExecutor(), (d, w) -> {
                                if (!done[0]) { done[0] = true; call.reject("cancel"); }
                            });
                    if (sub.length() > 0) b.setSubtitle(sub);
                    b.build().authenticate(cancel, getContext().getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                        @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            if (!done[0]) { done[0] = true; call.resolve(); }
                        }
                        @Override public void onAuthenticationError(int code, CharSequence msg) {
                            if (!done[0]) { done[0] = true; call.reject("cancel"); }
                        }
                    });
                } catch (Exception e) {
                    call.reject("cancel");
                }
            });
        }

        @Override
        protected void handleOnPause() {
            if (cancel != null) cancel.cancel();
        }
    }

    /* voice billing: speech-to-text inside the app and the phone's text-to-speech */
    @CapacitorPlugin(name = "Voice", permissions = { @Permission(alias = "mic", strings = { Manifest.permission.RECORD_AUDIO }) })
    public static class VoicePlugin extends Plugin {
        private TextToSpeech tts;
        private boolean ready = false;

        private SpeechRecognizer rec;
        private PluginCall waiting;
        private final Handler ui = new Handler(Looper.getMainLooper());
        /* the beep of the recogniser plays on one of these */
        private final int[] beepStreams = { AudioManager.STREAM_MUSIC, AudioManager.STREAM_SYSTEM, AudioManager.STREAM_NOTIFICATION };
        private final boolean[] muted = new boolean[3];
        private final Runnable unmute = () -> setMuted(false);

        private void setMuted(boolean on) {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            for (int i = 0; i < beepStreams.length; i++) {
                try {
                    if (on && !muted[i] && !am.isStreamMute(beepStreams[i])) {
                        am.adjustStreamVolume(beepStreams[i], AudioManager.ADJUST_MUTE, 0);
                        muted[i] = true;
                    } else if (!on && muted[i]) {
                        am.adjustStreamVolume(beepStreams[i], AudioManager.ADJUST_UNMUTE, 0);
                        muted[i] = false;
                    }
                } catch (SecurityException e) {
                    /* some phones do not allow this while Do Not Disturb is on */
                }
            }
        }

        @PluginMethod
        public void listen(PluginCall call) {
            if (getPermissionState("mic") != PermissionState.GRANTED) {
                requestPermissionForAlias("mic", call, "micDone");
                return;
            }
            start(call);
        }

        @PermissionCallback
        private void micDone(PluginCall call) {
            if (getPermissionState("mic") == PermissionState.GRANTED) start(call);
            else call.reject("Allow the microphone for this app to use voice billing");
        }

        /* live voice typing for the chat: words arrive as 'partial' events while the mic button is held */
        @PluginMethod
        public void dictate(PluginCall call) {
            if (getPermissionState("mic") != PermissionState.GRANTED) {
                requestPermissionForAlias("mic", call, "dictMicDone");
                return;
            }
            start(call, true);
        }

        @PermissionCallback
        private void dictMicDone(PluginCall call) {
            if (getPermissionState("mic") == PermissionState.GRANTED) start(call, true);
            else call.reject("Allow the microphone for this app to use voice typing");
        }

        /* the button was let go: finish listening, the final text comes back from dictate() */
        @PluginMethod
        public void stopDictate(PluginCall call) {
            ui.post(() -> {
                if (rec != null) rec.stopListening();
            });
            call.resolve();
        }

        private void start(final PluginCall call) {
            start(call, false);
        }

        private void start(final PluginCall call, final boolean live) {
            ui.post(() -> {
                finish("", null);
                if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                    call.reject("Voice typing is not available. Install or enable the Google app.");
                    return;
                }
                waiting = call;
                rec = null;
                try {
                    android.content.ComponentName gc = new android.content.ComponentName("com.google.android.googlequicksearchbox", "com.google.android.voicesearch.serviceapi.GoogleRecognitionService");
                    getContext().getPackageManager().getServiceInfo(gc, 0);
                    rec = SpeechRecognizer.createSpeechRecognizer(getContext(), gc);
                } catch (Exception ex) {
                    rec = null;
                }
                if (rec == null) rec = SpeechRecognizer.createSpeechRecognizer(getContext());
                rec.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle params) { }
                    @Override public void onBeginningOfSpeech() { }
                    @Override public void onRmsChanged(float rms) { }
                    @Override public void onBufferReceived(byte[] buffer) { }
                    @Override public void onEndOfSpeech() { }
                    @Override public void onPartialResults(Bundle partial) {
                        if (!live) return;
                        ArrayList<String> pr = partial.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        if (pr != null && !pr.isEmpty()) {
                            JSObject o = new JSObject();
                            o.put("text", pr.get(0));
                            notifyListeners("partial", o);
                        }
                    }
                    @Override public void onEvent(int type, Bundle params) { }

                    @Override public void onResults(Bundle results) {
                        ArrayList<String> r = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        finish(r != null && !r.isEmpty() ? r.get(0) : "", null);
                    }

                    @Override public void onError(int error) {
                        boolean quiet = error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
                                || error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || error == SpeechRecognizer.ERROR_CLIENT;
                        finish("", quiet ? null : "Could not hear you (voice error " + error + ")");
                    }
                });
                Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("lang", "bn-IN"));
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, call.getString("lang", "bn-IN"));
                i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
                long quiet = live ? 12000L : 2000L;
                if (live) i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, quiet);
                i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, quiet);
                ui.removeCallbacks(unmute);
                setMuted(true);
                rec.startListening(i);
            });
        }

        /* close the microphone, give the sound back (after the end beep has passed), then answer */
        private void finish(String text, String error) {
            final PluginCall call = waiting;
            waiting = null;
            if (rec != null) {
                rec.destroy();
                rec = null;
            }
            if (call == null) return;
            ui.postDelayed(() -> {
                if (waiting == null) setMuted(false);
                if (error != null) {
                    call.reject(error);
                    return;
                }
                JSObject o = new JSObject();
                o.put("text", text);
                call.resolve(o);
            }, 450);
        }

        @PluginMethod
        public void cancel(PluginCall call) {
            ui.post(() -> finish("", null));
            call.resolve();
        }

        @Override
        protected void handleOnPause() {
            ui.post(() -> {
                finish("", null);
                setMuted(false);
            });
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
