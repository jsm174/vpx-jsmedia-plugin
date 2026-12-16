Const cGameName = "whitewood"
Const BallSize = 50
Const BallMass = 1
Const tnob = 5
Const lob = 0
Dim gBot
Dim tablewidth : tablewidth = Table1.Width
Dim tableheight : tableheight = Table1.Height

ExecuteGlobal GetTextFile("controller.vbs")
ExecuteGlobal GetTextFile("core.vbs")
ExecuteGlobal GetTextFile("vpx-glf.vbs")

Dim Screens

Sub Table1_Init()
	Set Screens = CreateObject("BCP.Controller")
	Screens.RegisterDisplay "DefaultDisplay", 1280, 720, 0, False
	Screens.RegisterDisplay "mini", 480, 800, 1, False
	bcpDisplaySettings.Add "name", "DefaultDisplay"
	bcpDisplaySettings.Add "width", 1280
	bcpDisplaySettings.Add "height", 720
	bcpDisplaySettings.Add "id", 0
	bcpDisplaySettings.Add "dmdstyle", False
	bcpExeName = "media-controller"
	ConfigureGlfDevices
	Glf_Init Table1
End Sub

Sub Table1_Exit()
	Glf_Exit
End Sub

Sub Table1_KeyDown(ByVal keycode)
	Glf_KeyDown keycode
	If keycode = PlungerKey Then Plunger.Pullback
End Sub

Sub Table1_KeyUp(ByVal keycode)
	Glf_KeyUp keycode
	If keycode = PlungerKey Then Plunger.Fire
End Sub

Sub Table1_OptionEvent(ByVal eventId)
	Glf_Options eventId
End Sub

Sub ConfigureGlfDevices()
	ConfigurePlunger
	ConfigureFlippers
	ConfigureSounds
	CreateBackboxLights
	CreateAttractMode
	CreateBaseMode
End Sub

Sub ConfigurePlunger()
	With CreateGlfBallDevice("plunger")
		.BallSwitches = Array("s_plunger")
		.DefaultDevice = True
		.MechanicalEject = True
	End With
End Sub

Sub ConfigureFlippers()
	With CreateGlfFlipper("left")
		.Switch = "s_left_flipper"
		.ActionCallback = "LeftFlipperAction"
	End With
	With CreateGlfFlipper("right")
		.Switch = "s_right_flipper"
		.ActionCallback = "RightFlipperAction"
	End With
End Sub

Sub LeftFlipperAction(enabled)
	If enabled Then LeftFlipper.RotateToEnd Else LeftFlipper.RotateToStart
End Sub

Sub RightFlipperAction(enabled)
	If enabled Then RightFlipper.RotateToEnd Else RightFlipper.RotateToStart
End Sub

Sub ConfigureSounds()
	With CreateGlfSoundBus("music")
		.SystemType = "bcp"
	End With
	With CreateGlfSoundBus("sfx")
		.SystemType = "bcp"
	End With
	With CreateGlfSoundBus("voice")
		.SystemType = "bcp"
	End With
	With CreateGlfSound("music")
		.File = "music"
		.Bus = "music"
	End With
	With CreateGlfSound("spinner")
		.File = "spinner"
		.Bus = "sfx"
	End With
	With CreateGlfSound("sling")
		.File = "sling"
		.Bus = "voice"
	End With
	With CreateGlfSound("start")
		.File = "start"
		.Bus = "sfx"
	End With
	With CreateGlfSound("jackpot")
		.File = "jackpot"
		.Bus = "voice"
	End With
End Sub

Sub CreateBackboxLights()
	With CreateGlfShow("flicker_on")
		With .AddStep(Null, Null, .16)
			.Lights = Array("(lights)|37|(color)")
		End With
		With .AddStep(Null, Null, .16)
			.Lights = Array("(lights)|100|(color)")
		End With
		With .AddStep(Null, Null, .16)
			.Lights = Array("(lights)|24|(color)")
		End With
		With .AddStep(Null, Null, .16)
			.Lights = Array("(lights)|100|(color)")
		End With
		With .AddStep(Null, Null, .16)
			.Lights = Array("(lights)|70|(color)")
		End With
		With .AddStep(Null, Null, -1)
			.Lights = Array("(lights)|100|(color)")
		End With
	End With
	With CreateGlfMode("backbox", 10)
		.StartEvents = Array("reset_complete")
		With .ShowPlayer()
			With .EventName("mode_backbox_started")
				.Key = "backbox_lights"
				.Show = "flicker_on"
				.Loops = 0
				With .Tokens()
					.Add "lights", "l_backbox"
					.Add "color", "ffffff"
				End With
			End With
		End With
	End With
End Sub

Sub CreateAttractMode()
	With CreateGlfMode("attract", 120)
		.StartEvents = Array("reset_complete", "game_ended")
		.StopEvents = Array("ball_started")
		With .SlidePlayer()
			With .EventName("mode_attract_started")
				.Slide = "attract"
			End With
		End With
		With .SoundPlayer()
			With .EventName("mode_attract_started")
				.Sound = "music"
			End With
		End With
	End With
End Sub

Sub CreateBaseMode()
	With CreateGlfMode("base", 100)
		.StartEvents = Array("ball_started")
		.StopEvents = Array("ball_will_end", "tilt")
		With .EventPlayer()
			.Add "s_spinner_active", Array("spinner_counted")
			.Add "spinner_counted{current_player.spins >= 25}", Array("spinner_jackpot")
		End With
		With .VariablePlayer()
			With .EventName("mode_base_started")
				With .Variable("spins")
					.Action = "set"
					.Int = 0
				End With
			End With
			With .EventName("s_spinner_active")
				With .Variable("score")
					.Action = "add"
					.Int = 100
				End With
				With .Variable("spins")
					.Action = "add"
					.Int = 1
				End With
			End With
			With .EventName("spinner_jackpot")
				With .Variable("score")
					.Action = "add"
					.Int = 5000
				End With
				With .Variable("spins")
					.Action = "set"
					.Int = 0
				End With
			End With
			With .EventName("s_left_sling_active")
				With .Variable("score")
					.Action = "add"
					.Int = 10
				End With
			End With
			With .EventName("s_right_sling_active")
				With .Variable("score")
					.Action = "add"
					.Int = 10
				End With
			End With
		End With
		With .SlidePlayer()
			With .EventName("mode_base_started")
				.Slide = "game"
			End With
			With .EventName("spinner_jackpot")
				.Slide = "jackpot"
				.Expire = 3
			End With
			With .EventName("s_left_sling_active")
				.Slide = "sling"
				.Expire = 1
			End With
			With .EventName("s_right_sling_active")
				.Slide = "sling"
				.Expire = 1
			End With
		End With
		With .SoundPlayer()
			With .EventName("mode_base_started")
				.Sound = "start"
			End With
			With .EventName("s_spinner_active")
				.Sound = "spinner"
			End With
			With .EventName("spinner_jackpot")
				.Sound = "jackpot"
			End With
			With .EventName("s_left_sling_active")
				.Sound = "sling"
			End With
			With .EventName("s_right_sling_active")
				.Sound = "sling"
			End With
		End With
	End With
End Sub
