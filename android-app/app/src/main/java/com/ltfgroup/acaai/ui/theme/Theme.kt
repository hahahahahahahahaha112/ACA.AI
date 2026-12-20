package com.ltfgroup.acaai.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import com.ltfgroup.acaai.model.ThemeMode

// Light Theme Tokens
val AcaLightBg = Color(0xFFF4F8FC)
val AcaLightSurfaceAlt = Color(0xFFE8F1FA)
val AcaLightSurface = Color(0xFFFFFFFF)
val AcaLightAccent = Color(0xFF0B6EF3)
val AcaLightText = Color(0xFF0C264F)
val AcaLightMuted = Color(0xFF5A6D85)
val AcaLightBorder = Color(0xFFD2E2F2)

// Matte Black Dark Theme Tokens
val AcaDarkBg = Color(0xFF0D1117)
val AcaDarkSurface = Color(0xFF141A23)
val AcaDarkSurfaceAlt = Color(0xFF1B2330)
val AcaDarkAccent = Color(0xFF3B82F6)
val AcaDarkText = Color(0xFFF0F6FC)
val AcaDarkMuted = Color(0xFF93A4BA)
val AcaDarkBorder = Color(0xFF263142)

private val AcaLightColors = lightColorScheme(
    primary = AcaLightAccent,
    secondary = Color(0xFF14A3E6),
    background = AcaLightBg,
    surface = AcaLightSurface,
    surfaceVariant = AcaLightSurfaceAlt,
    onPrimary = Color.White,
    onBackground = AcaLightText,
    onSurface = Color(0xFF162233),
    onSurfaceVariant = AcaLightMuted,
    outline = AcaLightBorder
)

private val AcaDarkColors = darkColorScheme(
    primary = AcaDarkAccent,
    secondary = Color(0xFF60A5FA),
    background = AcaDarkBg,
    surface = AcaDarkSurface,
    surfaceVariant = AcaDarkSurfaceAlt,
    onPrimary = Color.White,
    onBackground = AcaDarkText,
    onSurface = Color(0xFFE6EEF8),
    onSurfaceVariant = AcaDarkMuted,
    outline = AcaDarkBorder
)

@Composable
fun AcaTheme(
    themeMode: ThemeMode = ThemeMode.LIGHT,
    content: @Composable () -> Unit
) {
    val useDark = when (themeMode) {
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    MaterialTheme(
        colorScheme = if (useDark) AcaDarkColors else AcaLightColors,
        content = content
    )
}
