package com.nodenote.app.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val SpaceBg = Color(0xFF03060B)
val GlassSurface = Color(0xD60C1322)
val GlassBorder = Color(0x2EFFFFFF)
val AccentCyan = Color(0xFF38BDF8)
val AccentAmber = Color(0xFFFBBF24)
val AccentGreen = Color(0xFF4ADE80)
val AccentRed = Color(0xFFF87171)

private val NodenoteDarkScheme = darkColorScheme(
    primary = AccentCyan,
    onPrimary = SpaceBg,
    background = SpaceBg,
    onBackground = Color(0xFFF1F5F9),
    surface = Color(0xFF0C1322),
    onSurface = Color(0xFFF1F5F9),
    secondary = Color(0xFFC084FC),
    error = AccentRed
)

@Composable
fun NodenoteTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = NodenoteDarkScheme,
        content = content
    )
}
