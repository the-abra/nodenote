package com.nodenote.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import com.nodenote.app.engines.SyncEngine
import com.nodenote.app.kernel.I18n
import com.nodenote.app.kernel.NoteGraph
import com.nodenote.app.kernel.SyncStatus
import com.nodenote.app.kernel.SyncStatusMode
import kotlinx.coroutines.launch
import java.text.DateFormat
import java.util.Date

@Composable
fun AccountDialog(
    syncEngine: SyncEngine,
    status: SyncStatus,
    apiUrl: String,
    lang: String,
    localPersonalGraph: NoteGraph,
    onApiUrlSave: (String) -> Unit,
    onNotify: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var urlInput by remember(apiUrl) { mutableStateOf(apiUrl) }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf("") }
    var pendingMergeAction by remember { mutableStateOf<((Boolean) -> Unit)?>(null) }

    val statusColor = when (status.mode) {
        SyncStatusMode.SYNCED -> AccentGreen
        SyncStatusMode.SYNCING -> AccentCyan
        SyncStatusMode.PENDING -> AccentAmber
        SyncStatusMode.ERROR, SyncStatusMode.CHALLENGE -> AccentRed
        else -> Color(0xFF94A3B8)
    }

    val lastSyncText = if (syncEngine.meta.lastSyncAt > 0L) {
        DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(syncEngine.meta.lastSyncAt))
    } else I18n.t("sync.neverSynced", lang)

    fun runAuth(isRegister: Boolean) {
        errorMsg = ""
        val run: (Boolean) -> Unit = { merge ->
            busy = true
            scope.launch {
                try {
                    if (isRegister) syncEngine.register(username, password, localPersonalGraph, merge)
                    else syncEngine.login(username, password, localPersonalGraph, merge)
                    password = ""
                    onDismiss()
                } catch (e: Exception) {
                    errorMsg = e.message ?: I18n.t("sync.errNetwork", lang)
                } finally {
                    busy = false
                }
            }
        }
        if (localPersonalGraph.nodes.isNotEmpty() && !syncEngine.isLoggedIn) {
            pendingMergeAction = run
        } else {
            run(false)
        }
    }

    Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(22.dp))
                .background(Color(0xFF0C1322))
                .border(1.dp, GlassBorder, RoundedCornerShape(22.dp))
                .verticalScroll(rememberScrollState())
                .padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    I18n.t("sync.title", lang),
                    color = Color.White,
                    fontSize = 17.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f)
                )
                IconButton(onClick = onDismiss, modifier = Modifier.size(32.dp)) {
                    Icon(Icons.Rounded.Close, contentDescription = null, tint = Color(0xFF94A3B8))
                }
            }

            // Status pill
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color(0x14FFFFFF))
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(Modifier.size(9.dp).clip(CircleShape).background(statusColor))
                Spacer(Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(status.label, color = Color.White, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
                    Text("${I18n.t("sync.lastSync", lang)}: $lastSyncText", color = Color(0xFF94A3B8), fontSize = 11.5.sp)
                }
            }

            if (syncEngine.lastError.isNotBlank()) {
                Text(
                    syncEngine.lastError,
                    color = AccentRed,
                    fontSize = 12.5.sp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color(0x1CF87171))
                        .padding(10.dp)
                )
            }

            if (errorMsg.isNotBlank()) {
                Text(errorMsg, color = AccentRed, fontSize = 12.5.sp)
            }

            // Backend API URL config
            Text(I18n.t("sync.apiLabel", lang), color = Color(0xFF94A3B8), fontSize = 12.sp)
            OutlinedTextField(
                value = urlInput,
                onValueChange = { urlInput = it },
                placeholder = { Text(I18n.t("sync.apiPlaceholder", lang), fontSize = 13.sp) },
                singleLine = true,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = Color.White,
                    unfocusedTextColor = Color.White,
                    focusedBorderColor = AccentCyan,
                    unfocusedBorderColor = Color(0x33FFFFFF)
                ),
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedButton(
                onClick = {
                    onApiUrlSave(urlInput.trim())
                    syncEngine.emitStatus()
                    onNotify(if (urlInput.isBlank()) I18n.t("sync.statusNoBackend", lang) else "URL saved")
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(I18n.t("sync.saveUrl", lang), color = AccentCyan)
            }

            HorizontalDivider(color = Color(0x1EFFFFFF))

            when {
                syncEngine.isLoggedIn && !syncEngine.isUnlocked -> {
                    Text(
                        "@${syncEngine.session?.username}",
                        color = Color.White,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Medium
                    )
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text(I18n.t("sync.password", lang)) },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White,
                            focusedBorderColor = AccentCyan,
                            unfocusedBorderColor = Color(0x33FFFFFF)
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Button(
                        enabled = !busy && password.isNotBlank(),
                        onClick = {
                            busy = true
                            errorMsg = ""
                            scope.launch {
                                try {
                                    syncEngine.unlock(password)
                                    password = ""
                                    onDismiss()
                                } catch (e: Exception) {
                                    errorMsg = e.message ?: I18n.t("sync.errWrongPassword", lang)
                                } finally {
                                    busy = false
                                }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = AccentCyan, contentColor = SpaceBg),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(I18n.t("sync.unlock", lang), fontWeight = FontWeight.SemiBold)
                    }
                    TextButton(
                        onClick = { scope.launch { syncEngine.logout() } },
                        modifier = Modifier.align(Alignment.End)
                    ) {
                        Text(I18n.t("sync.logout", lang), color = AccentRed)
                    }
                }

                syncEngine.isLoggedIn -> {
                    Text(
                        "@${syncEngine.session?.username}",
                        color = Color.White,
                        fontSize = 15.5.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Button(
                        enabled = !busy && !syncEngine.syncing && syncEngine.hasBackend,
                        onClick = {
                            busy = true
                            scope.launch {
                                syncEngine.syncNow(silent = false)
                                busy = false
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = AccentCyan, contentColor = SpaceBg),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Rounded.Sync, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(I18n.t("sync.syncNow", lang), fontWeight = FontWeight.SemiBold)
                    }
                    OutlinedButton(
                        onClick = { scope.launch { syncEngine.logout(); onDismiss() } },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(I18n.t("sync.logout", lang), color = AccentRed)
                    }
                }

                else -> {
                    OutlinedTextField(
                        value = username,
                        onValueChange = { username = it },
                        label = { Text(I18n.t("sync.username", lang)) },
                        singleLine = true,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White,
                            focusedBorderColor = AccentCyan,
                            unfocusedBorderColor = Color(0x33FFFFFF)
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text(I18n.t("sync.password", lang)) },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White,
                            focusedBorderColor = AccentCyan,
                            unfocusedBorderColor = Color(0x33FFFFFF)
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Button(
                            enabled = !busy && syncEngine.hasBackend,
                            onClick = { runAuth(false) },
                            colors = ButtonDefaults.buttonColors(containerColor = AccentCyan, contentColor = SpaceBg),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text(I18n.t("sync.login", lang), fontWeight = FontWeight.SemiBold)
                        }
                        OutlinedButton(
                            enabled = !busy && syncEngine.hasBackend,
                            onClick = { runAuth(true) },
                            modifier = Modifier.weight(1f)
                        ) {
                            Text(I18n.t("sync.register", lang), color = Color.White)
                        }
                    }
                }
            }
        }
    }

    pendingMergeAction?.let { callback ->
        AlertDialog(
            containerColor = Color(0xFF0E1627),
            title = { Text(I18n.t("sync.guestMergeTitle", lang), color = Color.White) },
            text = {
                Text(
                    I18n.t(
                        "sync.guestMergeBody",
                        lang,
                        mapOf("count" to localPersonalGraph.nodes.size.toString(), "user" to username.trim().lowercase())
                    ),
                    color = Color(0xFFCBD5E1)
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    pendingMergeAction = null
                    callback(true)
                }) {
                    Text(I18n.t("sync.guestMergeYes", lang), color = AccentCyan)
                }
            },
            dismissButton = {
                TextButton(onClick = {
                    pendingMergeAction = null
                    callback(false)
                }) {
                    Text(I18n.t("sync.guestMergeNo", lang), color = Color(0xFF94A3B8))
                }
            },
            onDismissRequest = { pendingMergeAction = null }
        )
    }
}
