package com.nodenote.app.engines

import android.content.Context
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import java.io.File

class VoiceEngine(
    private val context: Context,
    private val mediaDir: File,
    private val scope: CoroutineScope
) {
    private var recorder: MediaRecorder? = null
    private var player: MediaPlayer? = null
    private var meterJob: Job? = null
    private var playbackJob: Job? = null
    private var recordStartMs: Long = 0L

    private val _isRecording = MutableStateFlow(false)
    val isRecording: StateFlow<Boolean> = _isRecording

    private val _elapsedMs = MutableStateFlow(0L)
    val elapsedMs: StateFlow<Long> = _elapsedMs

    private val _amplitude = MutableStateFlow(0f)
    val amplitude: StateFlow<Float> = _amplitude

    private val _currentOutputFile = MutableStateFlow<File?>(null)
    val currentOutputFile: StateFlow<File?> = _currentOutputFile

    private val _playingFile = MutableStateFlow<String?>(null)
    val playingFile: StateFlow<String?> = _playingFile

    private val _playProgress = MutableStateFlow(0f)
    val playProgress: StateFlow<Float> = _playProgress

    private val _playDurationMs = MutableStateFlow(0)
    val playDurationMs: StateFlow<Int> = _playDurationMs

    private val _playPositionMs = MutableStateFlow(0)
    val playPositionMs: StateFlow<Int> = _playPositionMs

    fun startRecording(bitrateKbps: Int = 40): Boolean {
        stopPlayback()
        cancelRecording()
        mediaDir.mkdirs()

        val useOpusOgg = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
        val ext = if (useOpusOgg) "ogg" else "m4a"
        val outFile = File(mediaDir, "voice_${System.currentTimeMillis()}.$ext")
        val clampedBitrate = (bitrateKbps.coerceIn(24, 64)) * 1000

        return try {
            val rec = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(context)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }
            rec.apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                if (useOpusOgg) {
                    setOutputFormat(MediaRecorder.OutputFormat.OGG)
                    setAudioEncoder(MediaRecorder.AudioEncoder.OPUS)
                } else {
                    setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                    setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                }
                setAudioChannels(1)
                setAudioSamplingRate(24_000)
                setAudioEncodingBitRate(clampedBitrate)
                setOutputFile(outFile.absolutePath)
                prepare()
                start()
            }
            recorder = rec
            _currentOutputFile.value = outFile
            recordStartMs = System.currentTimeMillis()
            _elapsedMs.value = 0L
            _amplitude.value = 0f
            _isRecording.value = true

            meterJob?.cancel()
            meterJob = scope.launch {
                while (_isRecording.value) {
                    _elapsedMs.value = System.currentTimeMillis() - recordStartMs
                    val rawAmp = try { recorder?.maxAmplitude ?: 0 } catch (_: Exception) { 0 }
                    _amplitude.value = (rawAmp / 32767f).coerceIn(0f, 1f)
                    delay(80L)
                }
            }
            true
        } catch (_: Exception) {
            outFile.delete()
            releaseRecorder()
            false
        }
    }

    fun stopRecording(): File? {
        if (!_isRecording.value) return _currentOutputFile.value
        _isRecording.value = false
        meterJob?.cancel()
        val out = _currentOutputFile.value
        try {
            recorder?.stop()
        } catch (_: Exception) {
            out?.delete()
            _currentOutputFile.value = null
            releaseRecorder()
            return null
        }
        _elapsedMs.value = System.currentTimeMillis() - recordStartMs
        _amplitude.value = 0f
        releaseRecorder()
        return out?.takeIf { it.exists() && it.length() > 0L }
    }

    fun cancelRecording() {
        _isRecording.value = false
        meterJob?.cancel()
        try { recorder?.stop() } catch (_: Exception) { /* ignore */ }
        releaseRecorder()
        _currentOutputFile.value?.delete()
        _currentOutputFile.value = null
        _elapsedMs.value = 0L
        _amplitude.value = 0f
    }

    private fun releaseRecorder() {
        try { recorder?.reset() } catch (_: Exception) { /* ignore */ }
        try { recorder?.release() } catch (_: Exception) { /* ignore */ }
        recorder = null
    }

    fun togglePlayback(fileName: String) {
        val file = File(mediaDir, fileName)
        if (!file.exists()) return
        if (_playingFile.value == fileName && player?.isPlaying == true) {
            player?.pause()
            playbackJob?.cancel()
            _playingFile.value = null
            return
        }
        stopPlayback()
        try {
            val mp = MediaPlayer().apply {
                setDataSource(file.absolutePath)
                prepare()
                setOnCompletionListener {
                    stopPlayback()
                }
                start()
            }
            player = mp
            _playingFile.value = fileName
            _playDurationMs.value = mp.duration.coerceAtLeast(1)
            playbackJob?.cancel()
            playbackJob = scope.launch {
                while (player != null && _playingFile.value == fileName) {
                    val pos = try { player?.currentPosition ?: 0 } catch (_: Exception) { 0 }
                    val dur = _playDurationMs.value.coerceAtLeast(1)
                    _playPositionMs.value = pos
                    _playProgress.value = (pos.toFloat() / dur.toFloat()).coerceIn(0f, 1f)
                    delay(120L)
                }
            }
        } catch (_: Exception) {
            stopPlayback()
        }
    }

    fun seekPlayback(fileName: String, fraction: Float) {
        val mp = player ?: return
        if (_playingFile.value != fileName) return
        val target = (mp.duration * fraction.coerceIn(0f, 1f)).toInt()
        try {
            mp.seekTo(target)
            _playPositionMs.value = target
            _playProgress.value = fraction.coerceIn(0f, 1f)
        } catch (_: Exception) { /* ignore */ }
    }

    fun stopPlayback() {
        playbackJob?.cancel()
        try { player?.stop() } catch (_: Exception) { /* ignore */ }
        try { player?.release() } catch (_: Exception) { /* ignore */ }
        player = null
        _playingFile.value = null
        _playProgress.value = 0f
        _playPositionMs.value = 0
        _playDurationMs.value = 0
    }

    fun dispose() {
        cancelRecording()
        stopPlayback()
    }

    companion object {
        fun formatDuration(ms: Long): String {
            val sec = (ms / 1000L).coerceAtLeast(0L)
            return "%d:%02d".format(sec / 60L, sec % 60L)
        }
    }
}
