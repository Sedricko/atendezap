package app.zapresponder

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager

class ZapApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Diag.iniciar(this)
        Armazem.iniciar(this)
        Atendente.iniciar(this)
        Planilha.iniciar(this)
        // Travamento do app vai para o registro de erros antes de fechar (aparece no Diagnóstico depois)
        val antigo = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            Diag.erro("travamento", e.stackTraceToString().take(700))
            antigo?.uncaughtException(t, e)
        }
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CANAL_SERVICO, "Zap Responder rodando", NotificationManager.IMPORTANCE_LOW))
        nm.createNotificationChannel(NotificationChannel(CANAL_ALERTA, "Alertas do Zap Responder", NotificationManager.IMPORTANCE_HIGH))
    }

    companion object {
        const val CANAL_SERVICO = "servico"
        const val CANAL_ALERTA = "alertas"
    }
}
