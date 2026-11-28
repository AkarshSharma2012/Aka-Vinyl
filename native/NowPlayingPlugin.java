package app.akavinyl.player;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.util.Base64;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.util.List;

/** Exposes the phone's active media session (any music app) to the web layer. */
@CapacitorPlugin(name = "NowPlaying")
public class NowPlayingPlugin extends Plugin {
    private MediaSessionManager manager;
    private MediaController controller;
    private final Handler main = new Handler(Looper.getMainLooper());
    private String lastArtKey = "";

    private final MediaController.Callback callback = new MediaController.Callback() {
        @Override public void onPlaybackStateChanged(PlaybackState state) { push(false); }
        @Override public void onMetadataChanged(MediaMetadata metadata) { push(true); }
        @Override public void onSessionDestroyed() { main.post(() -> { bind(); push(true); }); }
    };

    private final MediaSessionManager.OnActiveSessionsChangedListener sessions = list -> main.post(() -> { bind(); push(true); });

    @Override
    public void load() {
        manager = (MediaSessionManager) getContext().getSystemService(Context.MEDIA_SESSION_SERVICE);
        listen();
    }

    private ComponentName listener() {
        return new ComponentName(getContext(), MediaListenerService.class);
    }

    private boolean granted() {
        return NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName());
    }

    private void listen() {
        if (manager == null || !granted()) return;
        try {
            manager.removeOnActiveSessionsChangedListener(sessions);
            manager.addOnActiveSessionsChangedListener(sessions, listener(), main);
            bind();
        } catch (SecurityException ignored) {
            // Access was revoked between the check and the call.
        }
    }

    /** Pick the session that is playing, else the most recent one. */
    private void bind() {
        if (manager == null || !granted()) return;
        List<MediaController> list;
        try {
            list = manager.getActiveSessions(listener());
        } catch (SecurityException e) {
            return;
        }
        MediaController pick = null;
        for (MediaController c : list) {
            PlaybackState s = c.getPlaybackState();
            if (s != null && s.getState() == PlaybackState.STATE_PLAYING) { pick = c; break; }
        }
        if (pick == null && !list.isEmpty()) pick = list.get(0);
        if (controller != null && (pick == null || !pick.getSessionToken().equals(controller.getSessionToken()))) {
            controller.unregisterCallback(callback);
        }
        if (pick != null && (controller == null || !pick.getSessionToken().equals(controller.getSessionToken()))) {
            pick.registerCallback(callback, main);
        }
        controller = pick;
    }

    private String appName(String pkg) {
        try {
            PackageManager pm = getContext().getPackageManager();
            ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
            return pm.getApplicationLabel(info).toString();
        } catch (Exception e) {
            return pkg;
        }
    }

    private JSObject state(boolean withArt) {
        JSObject o = new JSObject();
        if (controller == null) { o.put("active", false); return o; }
        MediaMetadata md = controller.getMetadata();
        PlaybackState ps = controller.getPlaybackState();
        o.put("active", md != null);
        o.put("app", appName(controller.getPackageName()));
        if (md != null) {
            String title = md.getString(MediaMetadata.METADATA_KEY_TITLE);
            String artist = md.getString(MediaMetadata.METADATA_KEY_ARTIST);
            if (artist == null) artist = md.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST);
            String album = md.getString(MediaMetadata.METADATA_KEY_ALBUM);
            o.put("title", title);
            o.put("artist", artist);
            o.put("album", album);
            o.put("duration", md.getLong(MediaMetadata.METADATA_KEY_DURATION));
            String key = title + "|" + artist + "|" + album;
            if (withArt || !key.equals(lastArtKey)) {
                Bitmap art = md.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART);
                if (art == null) art = md.getBitmap(MediaMetadata.METADATA_KEY_ART);
                if (art != null) {
                    o.put("art", encode(art));
                    lastArtKey = key;
                }
            }
        }
        if (ps != null) {
            long pos = ps.getPosition();
            if (ps.getState() == PlaybackState.STATE_PLAYING && ps.getLastPositionUpdateTime() > 0) {
                long dt = android.os.SystemClock.elapsedRealtime() - ps.getLastPositionUpdateTime();
                pos += (long) (dt * ps.getPlaybackSpeed());
            }
            o.put("position", Math.max(0, pos));
            o.put("playing", ps.getState() == PlaybackState.STATE_PLAYING || ps.getState() == PlaybackState.STATE_BUFFERING);
        }
        return o;
    }

    private static String encode(Bitmap bmp) {
        int max = 640;
        Bitmap b = bmp;
        if (bmp.getWidth() > max || bmp.getHeight() > max) {
            float k = Math.min((float) max / bmp.getWidth(), (float) max / bmp.getHeight());
            b = Bitmap.createScaledBitmap(bmp, Math.round(bmp.getWidth() * k), Math.round(bmp.getHeight() * k), true);
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.JPEG, 86, out);
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    private void push(boolean withArt) {
        notifyListeners("state", state(withArt));
    }

    @PluginMethod
    public void hasAccess(PluginCall call) {
        boolean g = granted();
        if (g) listen();
        JSObject r = new JSObject();
        r.put("granted", g);
        call.resolve(r);
    }

    @PluginMethod
    public void openAccessSettings(PluginCall call) {
        // Android 11+ can open Aka Vinyl's own switch directly instead of the full list.
        Intent i = null;
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
            i.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, listener().flattenToString());
            if (i.resolveActivity(getContext().getPackageManager()) == null) i = null;
        }
        if (i == null) i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(i);
        } catch (Exception e) {
            Intent list = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            list.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(list);
        }
        call.resolve();
    }

    /** App info page, where Android 13+ hides "Allow restricted settings" for apps installed from a file. */
    @PluginMethod
    public void openAppInfo(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    @PluginMethod
    public void getState(PluginCall call) {
        if (controller == null) listen();
        call.resolve(state(true));
    }

    @PluginMethod
    public void command(PluginCall call) {
        if (controller == null) bind();
        if (controller == null) { call.reject("Nothing is playing"); return; }
        MediaController.TransportControls t = controller.getTransportControls();
        String action = call.getString("action", "");
        switch (action) {
            case "play": t.play(); break;
            case "pause": t.pause(); break;
            case "next": t.skipToNext(); break;
            case "prev": t.skipToPrevious(); break;
            case "seek":
                Long p = call.getLong("position");
                if (p == null || p < 0) { call.reject("Bad position"); return; }
                t.seekTo(p);
                break;
            case "shuffle":
            case "repeat":
                // No standard API for these: press the player's own button if it publishes one.
                if (!pressCustom(action)) { call.reject("Not supported by this app"); return; }
                break;
            default: call.reject("Unknown action"); return;
        }
        call.resolve();
    }

    private boolean pressCustom(String kind) {
        PlaybackState ps = controller.getPlaybackState();
        if (ps == null || ps.getCustomActions() == null) return false;
        for (PlaybackState.CustomAction a : ps.getCustomActions()) {
            String id = a.getAction() == null ? "" : a.getAction().toLowerCase();
            String name = a.getName() == null ? "" : a.getName().toString().toLowerCase();
            if (id.contains(kind) || name.contains(kind)) {
                controller.getTransportControls().sendCustomAction(a, null);
                return true;
            }
        }
        return false;
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        listen();
        push(true);
    }

    @Override
    protected void handleOnDestroy() {
        if (controller != null) controller.unregisterCallback(callback);
        if (manager != null) manager.removeOnActiveSessionsChangedListener(sessions);
        super.handleOnDestroy();
    }
}
