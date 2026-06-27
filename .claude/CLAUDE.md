Build an audio and video analysis app that takes in one or multiple streams of audio and video as an input and marks regions that are likely to be empty


UI:
Left side: imports
Right side: analysis settings

Center: Current stream analysis
If video: 
analyze differences between frames (time between frames configurable in settings, do not analyze every frame for the sake of efficiency)

display what changed in the video between seconds
show a tag of what happens in the video (idle, likely idle, possibly idle, uncertain, possibly active, likely active, active) depending on activity and confidence


If audio:
analyze baseline noise level and measure how far a section deviates from that baseline

Same content and condfidence as video
In analysis panel, show a breakdown of current wavelengths, the background noise profile, and the difference

Top: run analysis and main controls

Bottom: timeline
A video editor style timeline with a playhead and selected track
the analysis displayed should be the selected track at the time of the playhead
Color parts of the timeline in tints and shades of red or blue depending on activity and confidence
solid red = active
white = uncertain
solid blue = idle





