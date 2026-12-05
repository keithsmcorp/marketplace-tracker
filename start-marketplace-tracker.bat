@echo off
rem Runs Marketplace Tracker on this PC for testing, at http://localhost:8740
rem (The real app is hosted online; this is only for trying changes before publishing.)
cd /d "%~dp0web"
start "" http://localhost:8740/
py -m http.server 8740
