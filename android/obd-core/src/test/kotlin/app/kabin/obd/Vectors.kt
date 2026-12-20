package app.kabin.obd

import java.io.File

/** `shared/obd-vectors.json` (Gradle `kabin.vectors` sistem özelliğiyle verilir). */
object Vectors {
    val root: Map<String, Any?> by lazy {
        val path = System.getProperty("kabin.vectors") ?: error("kabin.vectors tanımlı değil")
        MiniJson.parse(File(path).readText(Charsets.UTF_8)).asMap()
    }

    fun list(vararg path: String): List<Map<String, Any?>> {
        var node: Any? = root
        for (p in path) node = node.asMap()[p]
        return node.asList().map { it.asMap() }
    }

    fun hex(v: Any?): Int = (v as String).toInt(16)

    /** src/core/types.ts içinden SensorValues alan adları (sırasıyla). */
    fun tsSensorKeys(): List<String> {
        val path = System.getProperty("kabin.tsTypes") ?: error("kabin.tsTypes tanımlı değil")
        val src = File(path).readText(Charsets.UTF_8)
        val body = Regex("export interface SensorValues \\{([\\s\\S]*?)\\n\\}").find(src)
            ?: error("SensorValues bulunamadı")
        return Regex("^\\s*(\\w+)\\s*:", RegexOption.MULTILINE).findAll(body.groupValues[1])
            .map { it.groupValues[1] }.toList()
    }

    /** src/core/types.ts içinden TelemetrySample'ın ek alanları. */
    fun tsSampleExtraKeys(): List<String> {
        val src = File(System.getProperty("kabin.tsTypes")).readText(Charsets.UTF_8)
        val body = Regex("export interface TelemetrySample extends SensorValues \\{([\\s\\S]*?)\\n\\}").find(src)
            ?: error("TelemetrySample bulunamadı")
        return Regex("^\\s*(\\w+)\\s*:", RegexOption.MULTILINE).findAll(body.groupValues[1])
            .map { it.groupValues[1] }.toList()
    }
}
