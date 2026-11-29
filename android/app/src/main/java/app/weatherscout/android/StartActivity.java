package app.weatherscout.android;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;

import java.util.ArrayList;
import java.util.List;

/**
 * What the launcher icon (and the widget) opens. With no server saved yet it
 * shows the setup screen; otherwise it opens the web app full screen. It also
 * keeps the icon's long-press menu: Radar, Storm Center, Learn and "Change
 * server". The first three open that tab of the web app (EXTRA_ROUTE).
 */
public class StartActivity extends Activity {
    /** A web app route such as "map" or "learn/storms", opened after the server's address. */
    static final String EXTRA_ROUTE = "route";

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        addShortcuts();
        String base = ServerConfig.get(this);
        Intent next;
        if (base == null) {
            next = new Intent(this, ServerSetupActivity.class).putExtra(ServerSetupActivity.EXTRA_FIRST_RUN, true);
        } else {
            next = new Intent(this, TwaLauncherActivity.class);
            Uri data = getIntent().getData();
            String route = getIntent().getStringExtra(EXTRA_ROUTE);
            if (route != null && route.matches("[a-z/]+")) {
                data = Uri.parse(base).buildUpon().appendQueryParameter("app", "android").fragment(route).build();
            }
            if (data != null) next.setData(data);
        }
        startActivity(next);
        finish();
    }

    private void addShortcuts() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return;
        try {
            ShortcutManager sm = getSystemService(ShortcutManager.class);
            if (sm == null) return;
            List<ShortcutInfo> list = new ArrayList<>();
            list.add(tab("radar", "map", R.string.shortcutRadarShort, R.string.shortcutRadarLong));
            list.add(tab("storms", "learn/storms", R.string.shortcutStormsShort, R.string.shortcutStormsLong));
            list.add(tab("learn", "learn", R.string.shortcutLearnShort, R.string.shortcutLearnLong));
            Intent change = new Intent(Intent.ACTION_VIEW, Uri.parse("weatherscout://server"), this, ServerSetupActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            list.add(new ShortcutInfo.Builder(this, "change_server")
                .setShortLabel(getString(R.string.serverShortcutShort))
                .setLongLabel(getString(R.string.serverShortcutLong))
                .setIcon(Icon.createWithResource(this, R.mipmap.ic_launcher))
                .setIntent(change)
                .build());
            int max = sm.getMaxShortcutCountPerActivity();
            if (max > 0 && list.size() > max) list = list.subList(list.size() - max, list.size()); // keep "Change server"
            sm.setDynamicShortcuts(list);
        } catch (RuntimeException ignored) {
            // A launcher that limits shortcuts shouldn't stop the app opening.
        }
    }

    private ShortcutInfo tab(String id, String route, int shortLabel, int longLabel) {
        Intent open = new Intent(Intent.ACTION_MAIN, null, this, StartActivity.class)
            .putExtra(EXTRA_ROUTE, route)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        return new ShortcutInfo.Builder(this, id)
            .setShortLabel(getString(shortLabel))
            .setLongLabel(getString(longLabel))
            .setIcon(Icon.createWithResource(this, R.mipmap.ic_launcher))
            .setIntent(open)
            .build();
    }
}
