package app.zapresponder

import android.Manifest
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings

/** Um item da tela "Funcionar 24h". essencial = sem ele o app não liga as respostas. */
data class Item(val nome: String, val porque: String, val ok: Boolean, val essencial: Boolean, val abrir: List<Intent>, val conferir: Boolean = false)

object Permissoes {
    private fun pkg(ctx: Context) = Uri.parse("package:${ctx.packageName}")
    private fun detalhes(ctx: Context) = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg(ctx))

    fun lista(ctx: Context): List<Item> {
        val pm = ctx.getSystemService(PowerManager::class.java)
        val cm = ctx.getSystemService(ConnectivityManager::class.java)
        val notif = ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED &&
            ctx.getSystemService(NotificationManager::class.java).areNotificationsEnabled()
        return listOf(
            Item("Notificações", "mostrar o aviso fixo \"Zap Responder rodando\" e os alertas; sem ele o Android fecha o app",
                notif, true, listOf(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName))),
            Item("Bateria sem restrição", "o Android não \"adormecer\" o app com a tela apagada",
                pm.isIgnoringBatteryOptimizations(ctx.packageName), true,
                listOf(@Suppress("BatteryLife") Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg(ctx)))),
            Item("Sobrepor a outros apps", "manter o WhatsApp Web ativo em segundo plano (fica invisível)",
                Settings.canDrawOverlays(ctx), false, listOf(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkg(ctx)))),
            Item("Dados em segundo plano", "a internet do app não ser cortada no Economia de dados",
                cm.restrictBackgroundStatus != ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED, true,
                listOf(Intent(Settings.ACTION_IGNORE_BACKGROUND_DATA_RESTRICTIONS_SETTINGS, pkg(ctx)))),
            Item("Acesso às notificações", "resposta reserva: responder pela notificação se o WhatsApp Web cair",
                Reserva.permitido(ctx), false, listOf(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))),
            Item("Instalar atualizações", "o app instalar sozinho a versão nova (Instalar apps desconhecidos)",
                ctx.packageManager.canRequestPackageInstalls(), false, listOf(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, pkg(ctx)))),
            Item("Não pausar se não usado", "o Android não tirar as permissões do app depois de meses",
                ctx.packageManager.isAutoRevokeWhitelisted, false, listOf(detalhes(ctx))),
            Item("Ajuste da marca do celular", dicaDaMarca(),
                ZapService.prefs(ctx).getBoolean("marcaConferida", false), false, ajusteDaMarca(ctx), conferir = true),
        )
    }

    fun essenciaisOk(ctx: Context) = lista(ctx).filter { it.essencial }.all { it.ok }

    private val samsung = Build.MANUFACTURER.equals("samsung", true)

    private fun dicaDaMarca() = if (samsung)
        "Samsung: Bateria → Limites de uso em segundo plano → Apps que nunca suspendem → adicione o Zap Responder. O Android não deixa o app conferir: depois toque em \"Já conferi\"."
    else "${Build.MANUFACTURER}: liberar inicialização automática / \"nunca suspender\". O Android não deixa o app conferir: depois toque em \"Já conferi\"."

    /** Telas candidatas da marca deste celular (a tela abre a primeira que existir), e no fim a tela do app. */
    private fun ajusteDaMarca(ctx: Context): List<Intent> {
        val m = Build.MANUFACTURER.lowercase()
        val opcoes = when {
            samsung -> listOf(
                "com.samsung.android.lool" to "com.samsung.android.sm.ui.battery.BatteryActivity",
                "com.samsung.android.lool" to "com.samsung.android.sm.battery.ui.BatteryActivity",
                "com.samsung.android.sm" to "com.samsung.android.sm.ui.battery.BatteryActivity")
            m in setOf("xiaomi", "redmi", "poco") -> listOf("com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity")
            m in setOf("oppo", "realme", "oneplus") -> listOf(
                "com.coloros.safecenter" to "com.coloros.safecenter.permission.startup.StartupAppListActivity",
                "com.oplus.battery" to "com.oplus.powermanager.fuelgaue.PowerUsageModelActivity")
            m in setOf("huawei", "honor") -> listOf("com.huawei.systemmanager" to "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity")
            m == "vivo" -> listOf("com.vivo.permissionmanager" to "com.vivo.permissionmanager.activity.BgStartUpManagerActivity")
            m == "asus" -> listOf("com.asus.mobilemanager" to "com.asus.mobilemanager.autostart.AutoStartActivity")
            else -> emptyList()
        }
        return opcoes.map { (p, c) -> Intent().setComponent(ComponentName(p, c)) } +
            Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS) + detalhes(ctx)
    }
}
