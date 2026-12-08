package app.zapresponder

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.SystemClock

/** Religa o serviço: ao ligar o celular, depois de atualizar o app e a cada 15 min (se ele tiver sido fechado). */
class Vigia : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (i.action != ACAO) Diag.evento("vigia", i.action?.substringAfterLast('.') ?: "?")
        if (ZapService.ligado(c)) { ZapService.iniciar(c); agendar(c) }
    }

    companion object {
        const val ACAO = "app.zapresponder.VIGIA"
        fun agendar(c: Context) {
            val pi = PendingIntent.getBroadcast(c, 0, Intent(c, Vigia::class.java).setAction(ACAO), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            c.getSystemService(AlarmManager::class.java)
                .setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + 15 * 60_000, pi)
        }
    }
}
