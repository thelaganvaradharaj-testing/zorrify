document.addEventListener('DOMContentLoaded', () => {
    // --- ⚠️ 1. PASTE YOUR FIREBASE CONFIGURATION OBJECT HERE ---
    const firebaseConfig = {
        apiKey: "AIzaSyDxov3rYQoz1tnWxilxiXImK9mCyYuYvkk",
        authDomain: "zorrify-v2.firebaseapp.com",
        projectId: "zorrify-v2",
        storageBucket: "zorrify-v2.firebasestorage.app",
        messagingSenderId: "796231566887",
        appId: "1:796231566887:web:1e403aaab054953bdbf002",
        measurementId: "G-VPTJ12MCNW"
    };

    // --- ⚠️ 2. PASTE YOUR GOOGLE AI API KEY HERE ---
    const GEMINI_API_KEY = "AIzaSyC_Gi-YHkJYfcnVWTgxCFoE9gMVaMLyTqo";

    // --- Firebase Initialization ---
    // --- Firebase Initialization ---
    // The faulty if/else check has been removed.
    const app = firebase.initializeApp(firebaseConfig);
    const auth = firebase.auth();
    const db = firebase.firestore();
    const storage = firebase.storage();
    const googleProvider = new firebase.auth.GoogleAuthProvider();

    // --- UI Elements ---
    const loginPage = document.getElementById('login-page');
    const appContainer = document.getElementById('app-container');
    const mainContent = document.getElementById('main-content');
    const playerBar = document.getElementById('player-bar');
    const nowPlayingPage = document.getElementById('now-playing-page');
    const audioPlayer = document.getElementById('audio-player');
    const navItems = document.querySelectorAll('.nav-item');
    const loginBtn = document.getElementById('login-btn');

    // --- Global State ---
    let currentUser = null;
    let songs = []; // This will hold the public song library
    let currentUserMood = null;
    let currentSongIndex = -1;
    let nextSongIndex = -1;
    let isPlaying = false;
    let isMlRunning = false;

    const ui = {
        player: {
            playPauseBtns: [document.getElementById('play-pause-btn'), document.getElementById('player-bar-play-pause-btn')],
            nextBtn: document.getElementById('next-btn'),
            prevBtn: document.getElementById('prev-btn'),
            skipBtn: document.getElementById('skip-btn'),
            loopBtn: document.getElementById('loop-btn'),
            progressBar: document.getElementById('progress-bar'),
            currentTime: document.getElementById('current-time'),
            duration: document.getElementById('duration'),
            barArt: document.getElementById('player-bar-album-art'),
            barTitle: document.getElementById('player-bar-song-title'),
            barArtist: document.getElementById('player-bar-song-artist'),
            nowPlayingArt: document.getElementById('now-playing-album-art'),
            nowPlayingTitle: document.getElementById('now-playing-song-title'),
            nowPlayingArtist: document.getElementById('now-playing-song-artist'),
        }
    };

    const templates = {
        home: `
            <div class="p-4 home-gradient">
                <div id="home-header"></div>
                
                <h2 class="text-xl font-bold mb-3 mt-6">What's your vibe?</h2>
                <div id="mood-selector" class="flex flex-wrap gap-2 mb-6">
                    <button class="mood-btn bg-gray-700 hover:bg-gray-600 text-sm py-2 px-4 rounded-full" data-mood="Happy">😄 Happy</button>
                    <button class="mood-btn bg-gray-700 hover:bg-gray-600 text-sm py-2 px-4 rounded-full" data-mood="Energetic">⚡ Energetic</button>
                    <button class="mood-btn bg-gray-700 hover:bg-gray-600 text-sm py-2 px-4 rounded-full" data-mood="Chill">🧘 Chill</button>
                    <button class="mood-btn bg-gray-700 hover:bg-gray-600 text-sm py-2 px-4 rounded-full" data-mood="Focus">🚀 Focus</button>
                    <button class="mood-btn bg-gray-700 hover:bg-gray-600 text-sm py-2 px-4 rounded-full" data-mood="Sad">😔 Sad</button>
                    <button class="mood-btn bg-gray-700 hover:bg-gray-600 text-sm py-2 px-4 rounded-full" data-mood="Party">🎉 Party</button>
                </div>
                
                <h2 class="text-xl font-bold mb-3">Recently Played</h2>
                <div id="recently-played-list" class="flex overflow-x-auto space-x-4 no-scrollbar"></div>
            </div>
            <div class="p-4">
                <h2 class="text-xl font-bold mb-3">Up Next</h2>
                <div id="up-next-list"></div>
            </div>
    `,
        search: `<div class="p-4"><h1 class="text-2xl font-bold mb-4">Search</h1><div class="relative"><input type="text" id="search-input" placeholder="Search the library" class="bg-gray-700 w-full p-3 pl-10 rounded-md"><i class="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i></div><div id="search-results" class="mt-4 space-y-2"></div></div>`,
        library: `<div class="p-4"><div class="flex justify-between items-center mb-4"><h1 class="text-2xl font-bold">Full Library</h1><button id="sign-out-btn" class="text-sm text-gray-400 hover:text-white">Sign Out</button></div><div id="library-song-list" class="space-y-2"></div></div>`
    };

    // --- AUTHENTICATION ---
    auth.onAuthStateChanged(user => {
        if (user) {
            currentUser = user;
            loginPage.classList.add('hidden');
            appContainer.classList.remove('hidden');
            appContainer.classList.add('flex');
            initApp();
        } else {
            currentUser = null;
            songs = [];
            loginPage.classList.remove('hidden');
            appContainer.classList.add('hidden');
            appContainer.classList.remove('flex');
        }
    });

    loginBtn.addEventListener('click', () => {
        auth.signInWithPopup(googleProvider).catch(error => {
            console.error("Google Sign-In failed:", error);
            alert("Could not sign in. Please check console and ensure your domain is authorized in Firebase.");
        });
    });

    function initApp() {
        pruneUserHistory();
        setupEventListeners();
        navigateTo('home');
        fetchPublicSongs();
    }

    // --- NEW FUNCTION TO CLEAN UP OLD HISTORY ON STARTUP ---
    async function pruneUserHistory() {
        if (!db || !currentUser) return;
    
        const historyRef = db.collection('userHistory').doc(currentUser.uid);
        
        try {
            const doc = await historyRef.get();
            if (doc.exists) {
                const currentHistory = doc.data().history || [];
                if (currentHistory.length === 0) return; // Nothing to do
    
                // Calculate the timestamp for 2 hours ago
                const twoHoursAgo = Date.now() - (2 * 60 * 60 * 1000);
    
                // Filter the history, keeping only items newer than 2 hours
                const newHistory = currentHistory.filter(entry => entry.timestamp > twoHoursAgo);
    
                // If the list has changed, update it in Firestore
                if (newHistory.length < currentHistory.length) {
                    console.log("Pruning old history...");
                    await historyRef.update({ history: newHistory });
                }
            }
        } catch (error) {
            console.error("Error pruning user history:", error);
        }
    }

    // --- NAVIGATION AND EVENT LISTENERS ---
    function setupEventListeners() {
        navItems.forEach(item => item.addEventListener('click', () => navigateTo(item.dataset.page)));
        playerBar.addEventListener('click', () => nowPlayingPage.classList.remove('translate-y-full'));
        document.getElementById('collapse-player-btn').addEventListener('click', () => nowPlayingPage.classList.add('translate-y-full'));

        ui.player.playPauseBtns.forEach(btn => btn.addEventListener('click', e => { e.stopPropagation(); togglePlayPause(); }));
        ui.player.nextBtn.addEventListener('click', playNextSong);
        ui.player.prevBtn.addEventListener('click', playPrevSong);
        ui.player.skipBtn.addEventListener('click', skipCurrentSong);
        ui.player.loopBtn.addEventListener('click', () => { audioPlayer.loop = !audioPlayer.loop; ui.player.loopBtn.classList.toggle('text-green-500', audioPlayer.loop); });

        audioPlayer.addEventListener('timeupdate', updateProgress);
        audioPlayer.addEventListener('ended', onSongEnd);
        ui.player.progressBar.addEventListener('input', scrub);
    }

    function navigateTo(page) {
        mainContent.innerHTML = templates[page];
        navItems.forEach(item => item.classList.toggle('active-nav-item', item.dataset.page === page));

        if (page === 'home') {
            document.getElementById('home-header').innerHTML = `<h1 class="text-3xl font-bold">Welcome, ${currentUser.displayName.split(' ')[0]}</h1>`;
            renderRecentlyPlayed();
            renderUpNext();
        } else if (page === 'search') {
            document.getElementById('search-input').addEventListener('input', handleSearch);
            renderSongList(document.getElementById('search-results'), songs);
        } else if (page === 'library') {
            document.getElementById('sign-out-btn').addEventListener('click', () => auth.signOut());
            renderSongList(document.getElementById('library-song-list'), songs);
        }
    }

    // --- FIREBASE BACKEND LOGIC (Public Library) ---
    async function fetchPublicSongs() {
        if (!db) return;
        try {
            const snapshot = await db.collection('songs').orderBy('createdAt', 'desc').get();
            songs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

            const activePage = document.querySelector('.nav-item.active-nav-item');
            if (activePage) navigateTo(activePage.dataset.page);

        } catch (error) {
            console.error("Error fetching public song library:", error);
            mainContent.innerHTML = "<p class='p-4 text-red-400'>Could not load songs from the library.</p>";
        }
    }

    // --- UI RENDERING ---
    function renderSongList(container, songArray) {
        if (!container) return;
        container.innerHTML = songArray.length === 0 ? '<p class="text-gray-400">No songs found.</p>' : '';
        songArray.forEach(song => {
            const songIndex = songs.findIndex(s => s.id === song.id);
            const el = document.createElement('div');
            el.className = 'flex items-center p-2 rounded-md hover:bg-gray-700 cursor-pointer';
            el.innerHTML = `<img src="${song.albumArtUrl || `https://placehold.co/48x48/2d3748/ffffff?text=${encodeURIComponent(song.title.charAt(0).toUpperCase())}`}" class="w-12 h-12 rounded-md mr-4"><div class="truncate"><h4 class="font-semibold truncate">${song.title}</h4><p class="text-sm text-gray-400 truncate">${song.artist}</p></div>`;
            el.addEventListener('click', () => playSong(songIndex));
            container.appendChild(el);
        });
    }

    async function renderRecentlyPlayed() {
        const container = document.getElementById('recently-played-list');
        if (!container || !currentUser) return;
        container.innerHTML = '<p class="text-gray-400">Loading history...</p>';

        const history = await getUserHistory();
        const recentSongs = history.map(h => songs.find(s => s.id === h.songId)).filter(Boolean);
        const uniqueRecentSongs = recentSongs.filter((v, i, a) => a.findIndex(t => (t.id === v.id)) === i).slice(0, 10);

        container.innerHTML = uniqueRecentSongs.length === 0 ? '<p class="text-gray-400">Play a song to see it here.</p>' : '';
        uniqueRecentSongs.forEach(song => {
            const songIndex = songs.findIndex(s => s.id === song.id);
            const el = document.createElement('div');
            el.className = 'flex-shrink-0 w-32 cursor-pointer';
            el.innerHTML = `<img src="${song.albumArtUrl || `https://placehold.co/128x128/2d3748/ffffff?text=${encodeURIComponent(song.title.charAt(0).toUpperCase())}`}" class="w-32 h-32 rounded-md mb-2"><p class="text-sm font-semibold truncate">${song.title}</p>`;
            el.addEventListener('click', () => playSong(songIndex));
            container.appendChild(el);
        });
    }

    function renderUpNext() {
        const container = document.getElementById('up-next-list');
        if (!container) return;
        if (nextSongIndex === -1 || !songs[nextSongIndex]) {
            container.innerHTML = '<p class="text-gray-400">Play a song to get a recommendation.</p>';
            return;
        }
        renderSongList(container, [songs[nextSongIndex]]);
    }

    function handleSearch(e) {
        const term = e.target.value.toLowerCase();
        const filtered = songs.filter(s => s.title?.toLowerCase().includes(term) || s.artist?.toLowerCase().includes(term));
        renderSongList(document.getElementById('search-results'), filtered);
    }

    // --- PLAYER LOGIC ---
    // --- PLAYER LOGIC ---
    function playSong(index) {
        if (index < 0 || index >= songs.length) return;
        currentSongIndex = index;
        const song = songs[currentSongIndex];
    
        // --- MODIFIED LOGIC STARTS HERE ---
    
        // 1. Immediately update the UI with title, artist, etc., so it feels fast.
        updatePlayerUI(song);
        isPlaying = true;
        updatePlayPauseIcons();
    
        // 2. Check if the song object has the required 'fileName' field.
        if (!song.fileName) {
            console.error("This song in your database is missing the 'fileName' field.", song);
            alert("Error: Cannot play song because the 'fileName' is missing in Firestore.");
            isPlaying = false;
            updatePlayPauseIcons();
            return;
        }
    
        // 3. Use the fileName to create a reference to the file in Firebase Storage.
        const songRef = storage.ref(`songs/${song.fileName}`);
    
        // 4. Asynchronously get the public download URL from Storage.
        songRef.getDownloadURL()
            .then(url => {
                // 5. Once we have the real URL, set it as the audio source and play.
                audioPlayer.src = url;
                audioPlayer.play().catch(e => {
                    console.error("Audio play failed:", e);
                    isPlaying = false; // Correct the state if playing fails
                    updatePlayPauseIcons();
                });
    
                // 6. Update history and get the next AI recommendation.
                updateUserHistoryInFirestore(song, 'played');
                getMlRecommendation();
            })
            .catch(error => {
                // This will happen if the fileName in Firestore doesn't match any file in Storage.
                console.error("Error getting download URL:", error);
                alert(`Could not load song: "${song.title}". Check that the fileName in your database matches the file in Firebase Storage.`);
                isPlaying = false;
                updatePlayPauseIcons();
            });
    }

    function onSongEnd() { updateUserHistoryInFirestore(songs[currentSongIndex], 'finished'); playNextSong(); }
    function playNextSong() { if (songs.length === 0) return; const songToPlay = (nextSongIndex !== -1 && nextSongIndex < songs.length) ? nextSongIndex : (currentSongIndex + 1) % songs.length; playSong(songToPlay); }
    function playPrevSong() { if (songs.length === 0) return; const prevIndex = (currentSongIndex - 1 + songs.length) % songs.length; playSong(prevIndex); }
    function skipCurrentSong() { if (currentSongIndex === -1) return; updateUserHistoryInFirestore(songs[currentSongIndex], 'skipped'); playNextSong(); }
    function togglePlayPause() { if (currentSongIndex === -1 && songs.length > 0) { playSong(0); return; } if (audioPlayer.paused) { audioPlayer.play(); } else { audioPlayer.pause(); } isPlaying = !audioPlayer.paused; updatePlayPauseIcons(); }

    // --- UI UPDATE FUNCTIONS ---
    function updatePlayerUI(song) {
        playerBar.classList.remove('hidden');
        const artUrl = song.albumArtUrl || `https://placehold.co/300x300/2d3748/ffffff?text=${encodeURIComponent(song.title.charAt(0).toUpperCase())}`;
        ui.player.barArt.src = artUrl.replace('300x300', '48x48');
        ui.player.barTitle.textContent = song.title;
        ui.player.barArtist.textContent = song.artist;
        ui.player.nowPlayingArt.src = artUrl;
        ui.player.nowPlayingTitle.textContent = song.title;
        ui.player.nowPlayingArtist.textContent = song.artist;
        updatePlayPauseIcons();
    }

    function updatePlayPauseIcons() {
        const icon = isPlaying ? 'fa-pause' : 'fa-play';
        ui.player.playPauseBtns.forEach(btn => { btn.innerHTML = `<i class="fas ${icon}"></i>`; });
    }

    function updateProgress() {
        const { currentTime, duration } = audioPlayer;
        if (!isNaN(duration)) {
            ui.player.progressBar.value = (currentTime / duration) * 100;
            ui.player.currentTime.textContent = formatTime(currentTime);
            ui.player.duration.textContent = formatTime(duration);
        }
    }

    function scrub(e) { if (!isNaN(audioPlayer.duration)) { audioPlayer.currentTime = (e.target.value / 100) * audioPlayer.duration; } }
    function formatTime(s) { if (isNaN(s)) return '0:00'; const min = Math.floor(s / 60); const sec = Math.floor(s % 60); return `${min}:${sec < 10 ? '0' : ''}${sec}`; }

    // --- PERSONALIZED RECOMMENDATION ENGINE ---
    async function updateUserHistoryInFirestore(song, type) {
        if (!db || !currentUser || !song) return;
        const historyRef = db.collection('userHistory').doc(currentUser.uid);
        // --- THIS LINE IS THE FIX ---
        const newHistoryEntry = { songId: song.id, title: song.title, type: type, timestamp: Date.now() };
    
        try {
            const doc = await historyRef.get();
            if (doc.exists) {
                let currentHistory = doc.data().history || [];
                currentHistory.push(newHistoryEntry);
                if (currentHistory.length > 20) {
                    currentHistory = currentHistory.slice(-20); // Keep only the last 20 items
                }
                await historyRef.update({ history: currentHistory });
            } else {
                // Create the document if it doesn't exist
                await historyRef.set({ history: [newHistoryEntry] });
            }
        } catch (error) {
            console.error("Error updating history:", error);
        }
    }

    async function getUserHistory() {
        if (!db || !currentUser) return [];
        try {
            const historyDoc = await db.collection('userHistory').doc(currentUser.uid).get();
            if (historyDoc.exists) {
                return (historyDoc.data().history || []).sort((a, b) => b.timestamp - a.timestamp);
            }
            return [];
        } catch (e) {
            console.error("Could not fetch user history.");
            return [];
        }
    }

    async function getMlRecommendation() {
        if (isMlRunning || songs.length < 2 || GEMINI_API_KEY === "YOUR_GEMINI_API_KEY") {
            nextSongIndex = (currentSongIndex + 1) % songs.length;
            renderUpNext();
            return;
        }
        isMlRunning = true;
        const upNextContainer = document.getElementById('up-next-list');
        if (upNextContainer) upNextContainer.innerHTML = '<div class="flex items-center text-gray-400 italic"><div class="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>AI is curating...</div>';
    
        const userHistory = (await getUserHistory()).slice(0, 10).map(h => `${h.title} (${h.type})`);
    
        const prompt = `You are 'Zorro', the expert AI DJ for the music app Zorrify. Your goal is to create a seamless, world-class listening experience by picking the perfect next song. Analyze the user's context and data with extreme care.
    
        CONTEXT & RULES:
        1.  **MOOD IS KING**: The user's explicitly selected mood is the most important signal. Your choice MUST align with the definition below. If no mood is selected, infer it from the recent history.
            - **Happy**: Uplifting, positive lyrics, major keys, feel-good vibe.
            - **Energetic**: High tempo, strong beat, suitable for a workout or driving.
            - **Chill**: Low tempo, relaxing, acoustic, atmospheric, good for unwinding.
            - **Focus**: Primarily instrumental, minimal vocals, ambient, lo-fi, not distracting.
            - **Sad**: Emotional, melancholic, slower tempo, expressive vocals.
            - **Party**: Danceable, popular, high energy, strong rhythm.
    
        2.  **HISTORY MATTERS**:
            - A song marked 'finished' is a strong POSITIVE signal. The user likes this vibe. Find something similar.
            - A song marked 'skipped' is a strong NEGATIVE signal for THIS SESSION. The user is not in the mood for that vibe *right now*. DO NOT recommend a song with a similar tempo, genre, or artist in this session.
            - A song marked 'played' is a neutral signal.
    
        3.  **BE A DJ**: Think about musical flow. Consider tempo, genre, and instrumentation. The next song should feel like a natural continuation, not a random jump.
        
        4.  **NO REPEATS**: NEVER recommend the song that is currently playing.
    
        USER DATA:
        - **User's Selected Mood**: "${currentUserMood || 'Not specified (infer from history)'}"
        - **Entire Song Library**: ${JSON.stringify(songs.map(s => ({ title: s.title, artist: s.artist })))}
        - **Currently Playing**: "${songs[currentSongIndex].title}" by ${songs[currentSongIndex].artist}.
        - **Recent Listening Session (most recent last)**: [${userHistory.join(', ')}].
    
        THE TASK:
        Based on all the rules and data, select the ONE best song from the library to play next. Respond with ONLY the raw JSON object for the chosen song.
        Example: {"title": "Song Title", "artist": "Artist Name"}
        NO EXPLANATIONS. NO MARKDOWN. JUST THE RAW JSON.`;
    
        try {
            const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash-latest:generateContent?key=${GEMINI_API_KEY}`;
            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
            });
            if (!response.ok) throw new Error(`API error: ${response.status}`);
            
            const result = await response.json();
            if (!result.candidates || !result.candidates[0].content || !result.candidates[0].content.parts[0].text) {
                 throw new Error("Invalid response structure from API.");
            }
            const recommendedText = result.candidates[0].content.parts[0].text;
    
            // --- THIS IS THE FIX ---
            // Clean the string to remove markdown and get pure JSON
            const cleanedText = recommendedText.replace(/```json|```/g, '').trim();
            const recommendedSong = JSON.parse(cleanedText);
            // --- END OF FIX ---
            
            nextSongIndex = songs.findIndex(s => s.title === recommendedSong.title && s.artist === recommendedSong.artist);
            
            if (nextSongIndex === -1 || nextSongIndex === currentSongIndex) {
                throw new Error("AI recommended an invalid or current song.");
            }
        } catch (error) {
            console.error("ML Recommendation failed, using fallback:", error);
            let fallbackIndex = (currentSongIndex + 1) % songs.length;
            const recentlyPlayedIds = (await getUserHistory()).map(h => h.songId);
            for (let i = 0; i < songs.length; i++) {
                const potentialIndex = (currentSongIndex + 1 + i) % songs.length;
                if (!recentlyPlayedIds.includes(songs[potentialIndex].id)) {
                    fallbackIndex = potentialIndex;
                    break;
                }
            }
            nextSongIndex = fallbackIndex;
        }
        
        renderUpNext();
        isMlRunning = false;
    }

    // Start the application if Firebase is configured
    if (app) {
        // The auth listener will trigger initApp() after login
    }
});





