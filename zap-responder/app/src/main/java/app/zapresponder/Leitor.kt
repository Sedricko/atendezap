package app.zapresponder

import android.graphics.BitmapFactory
import android.util.Base64
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions

/** "Ler Texto em Imagens": lê as letras de uma imagem no próprio celular (sem internet, sem chave; a imagem não sai do aparelho). */
object Leitor {
    private val leitor by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }

    /** fim volta na linha principal com o texto lido (em uma linha), ou a falha. */
    fun ler(b64: String, fim: (Result<String>) -> Unit) {
        // Nada daqui pode derrubar o app: qualquer falha do leitor volta como erro e a mensagem segue sem o texto da imagem.
        runCatching {
            val img = Base64.decode(b64, Base64.DEFAULT).let { BitmapFactory.decodeByteArray(it, 0, it.size) } ?: error("não abri a imagem")
            leitor.process(InputImage.fromBitmap(img, 0))
                .addOnSuccessListener { fim(Result.success(it.text.replace(Regex("\\s+"), " ").trim().take(4000))) }
                .addOnFailureListener { fim(Result.failure(it)) }
        }.onFailure { fim(Result.failure(it)) }
    }
}
