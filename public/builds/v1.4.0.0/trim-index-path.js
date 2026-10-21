if(location.pathname.endsWith("/index.html"))history.replaceState(history.state,"",location.pathname.slice(0,-10)+location.search+location.hash);
