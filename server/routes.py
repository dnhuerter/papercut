"""Which address leads to which answer. Look here first to find the code behind a request."""

from __future__ import annotations

from answers import export, folders, recording, search, service, transcribing, voice

ROUTES = {
    ("GET", "/api/health"): service.get_health,
    ("GET", "/api/state"): service.get_state,
    ("PUT", "/api/state"): service.put_state,
    ("POST", "/api/original"): service.post_original,
    ("GET", "/api/list"): folders.get_list,
    ("GET", "/api/recording"): recording.get_recording,
    ("GET", "/api/peaks"): recording.get_peaks,
    ("GET", "/api/peaks/fine"): recording.get_fine_peaks,
    ("PUT", "/api/markers"): recording.put_markers,
    ("POST", "/api/moved"): recording.post_moved,
    ("GET", "/api/transcripts"): search.get_transcripts,
    ("GET", "/api/search"): search.get_search,
    ("POST", "/api/meaning"): search.post_meaning,
    ("GET", "/api/meaning"): search.get_meaning,
    ("POST", "/api/quotes"): search.post_quotes,
    ("POST", "/api/nearby"): search.post_nearby,
    ("POST", "/api/linked"): search.post_linked,
    ("GET", "/api/queue"): transcribing.get_queue,
    ("POST", "/api/queue"): transcribing.post_queue,
    ("POST", "/api/transcribe"): transcribing.post_transcribe,
    ("PUT", "/api/speed"): transcribing.put_speed,
    ("POST", "/api/import"): folders.post_import,
    ("POST", "/api/speakers"): recording.post_speakers,
    ("PUT", "/api/speakers"): recording.put_speakers,
    ("POST", "/api/voice"): voice.post_voice,
    ("POST", "/api/export"): export.post_export,
    ("POST", "/api/pick-recordings"): folders.post_pick_recordings,
    ("POST", "/api/unlist"): folders.post_unlist,
    ("POST", "/api/reveal"): export.post_reveal,
}
