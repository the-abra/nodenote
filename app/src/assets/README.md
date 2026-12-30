# Cirrus

`cirrus.webp` was created with the built-in Imagegen tool and encoded as WebP. The original prompt follows.

```
Use case: stylized-concept
Asset type: full-bleed distant sky texture for a real-time 3D planetarium. Wide landscape 2048x1152.
A gorgeous, nocturnal deep-space photograph from within a star cloud. Wispy, finely filigreed nebula dust stretches diagonally into infinity, coming into frame at the lower left in glacial teal blue then dissolving into the dark centre then reappearing at the upper right in muted ultramarine indigo with a few delicate lavender details. Immense dark negative space. Broken, asymmetric, complex shapes of interstellar cirrus and intricate tendrils of obscuring dust, gently backlit. A sparse variety of infinitesimal stars far behind. Deep parallax, rich dimensionality, elegant, soft and ethereal but very fine and detailed at full resolution. Scientific long exposure astrophotography with the delicacy and depth of the best analog sci-fi matte paintings. Subtle dark tones, inky navy bordering on black occupies 75% of image. Colour concentrated in narrow billows left and right. Keep most of central third dark and quiet so separately rendered planets can be seen. No horizon, no planets, no sun, no large flares, no hard streaks, no orbits, no central object, no galaxies, no bright white areas, no illustration outlines, absolutely no type, letters, graphics, overlay, watermark, icons or UI.
```

# Cirrus 360

`cirrus-360.webp` is an equirectangular environment made with the built-in Imagegen tool. The input reference was `cirrus.webp`. The sky shader blends the high-detail front field with this panorama, closes the longitude seam and fades the pole singularities.

```
Use case: background-extraction and environment extension for 3D rendering.
Produce a true full-sphere 360 by 180 degrees seamless equirectangular sky dome map in 2:1 ratio, highest available resolution. Attached image 1 is the central/front field of view, a reference for style and exposure. Extend this space in all directions, north, south, left, right and behind the viewer. Extra-wide full spherical panorama. The attached composition of turquoise on the left, blue on the right around black negative space should occupy just the central one fifth of the horizontal panorama. Place many new very finely detailed, intricate and dissimilar interconnected translucent cirrus clouds of cosmic dust across the rest of the map. In the outer thirds place dramatic, finely threaded, contrasting blue and teal wispy nebula filaments with long distant dust lanes. No bilateral symmetry. Photo-real long exposure astronomy with exceptionally fine detail down to the faintest whisps. Delicate, rare, tiny starlight, a subtle Milky Way arch. Predominantly very dark, inky near-black negative space. Preserve exact restrained and cool exposure of the reference. Absolutely no planets, no horizon, no hard bright sun, no large stars, no orbits, spacecraft, black holes, land, surfaces, no diagrams, lines, no text. This is the entire 360 degree spherical environment texture, not a depiction of a sphere. Make both left and right edges match up seamlessly with the same very dark blue/black sky. Poles at top and bottom edges should be smooth unvarying deep dark sky. No borders.
```
