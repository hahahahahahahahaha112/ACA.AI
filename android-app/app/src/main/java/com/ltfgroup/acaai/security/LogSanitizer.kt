package com.ltfgroup.acaai.security

object LogSanitizer {
    private val secretRegex = Regex("""(AIza|sk-|Bearer\s+)[A-Za-z0-9._-]+""", RegexOption.IGNORE_CASE)
    private val unixPathRegex = Regex("/[A-Za-z0-9._/-]{12,}")

    fun sanitize(input: String?, maxLength: Int = 220): String {
        if (input.isNullOrBlank()) return "Terjadi gangguan tak terduga."
        return input.replace(secretRegex, "[redacted]")
            .replace(unixPathRegex, "[path]")
            .lineSequence().firstOrNull().orEmpty().trim().take(maxLength)
            .ifBlank { "Terjadi gangguan tak terduga." }
    }
}
