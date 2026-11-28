package app.akavinyl.player;

import android.service.notification.NotificationListenerService;

/**
 * Required by Android to read other apps' media sessions. Aka Vinyl never reads, stores or
 * sends notification content: this service only exists so the media session list is visible.
 */
public class MediaListenerService extends NotificationListenerService {
}
