#include "VidaLocaPlayerController.h"
#include "ChaosVehicleMovementComponent.h"
#include "Engine/GameInstance.h"
#include "Engine/LocalPlayer.h"
#include "EnhancedInputComponent.h"
#include "EnhancedInputSubsystems.h"
#include "InputAction.h"
#include "InputMappingContext.h"
#include "InputModifiers.h"
#include "GameFramework/SpringArmComponent.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Gameplay/VidaLocaEffectsSubsystem.h"
#include "Gameplay/VidaLocaVehiclePawn.h"
#include "Kismet/GameplayStatics.h"
#include "Network/VidaLocaApiSubsystem.h"
#include "Network/VidaLocaRealtimeSubsystem.h"
#include "UI/VidaLocaHUD.h"
#include "WheeledVehiclePawn.h"

void AVidaLocaPlayerController::BeginPlay()
{
	Super::BeginPlay();
	PrimaryActorTick.bCanEverTick = true;
	bEnableClickEvents = true;
	bEnableTouchEvents = true;
	ApplyDefaultMappingContext();
#if PLATFORM_ANDROID
	SetVirtualJoystickVisibility(true);
#endif

	bIntroFlyInActive = true;
	IntroElapsedSec = 0.0f;

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaEffectsSubsystem* Fx = GI->GetSubsystem<UVidaLocaEffectsSubsystem>())
		{
			Fx->StartCityAmbience(GetWorld());
		}
	}

	const FString LevelName = UGameplayStatics::GetCurrentLevelName(this, true);
	FString Title = TEXT("MADRID · GRAN VIA");
	if (LevelName.Contains(TEXT("Marbella"))) Title = TEXT("MARBELLA · PUERTO BANUS");
	else if (LevelName.Contains(TEXT("Barcelona"))) Title = TEXT("BARCELONA · GOTICO & RAMBLAS");
	else if (LevelName.Contains(TEXT("Ibiza"))) Title = TEXT("IBIZA · MARINA BOTAFOCH");
	else if (LevelName.Contains(TEXT("Casino"))) Title = TEXT("GRAN CASINO MADRID · VIP +18");

	if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(GetHUD()))
	{
		HUD->StartCinematicIntroBanner(Title, TEXT("VIDALOCA MMORPG (+18) · [Tab] Smartphone  [Q/V] Combate  [E/F] Coches y Casino"), IntroDurationSec);
	}
}

void AVidaLocaPlayerController::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	// Sync, drift & crash SFX on generic AWheeledVehiclePawn (Matrix Awakens cars)
	if (AWheeledVehiclePawn* ChaosVeh = PossessedChaosVehicle.Get())
	{
		const FVector Vel = ChaosVeh->GetVelocity();
		const float SpeedKmh = Vel.Size2D() * 0.036f;
		const double NowSec = FPlatformTime::Seconds();
		if (LastChaosSpeedKmh >= 38.0f && (LastChaosSpeedKmh - SpeedKmh) >= 28.0f && (NowSec - LastChaosCrashSfxSec) >= 0.5)
		{
			LastChaosCrashSfxSec = NowSec;
			if (UVidaLocaEffectsSubsystem* Fx = GetGameInstance() ? GetGameInstance()->GetSubsystem<UVidaLocaEffectsSubsystem>() : nullptr)
			{
				Fx->PlayVehicleCrash(GetWorld(), ChaosVeh->GetActorLocation(), LastChaosSpeedKmh);
			}
		}
		const float LatSpeed = FMath::Abs(FVector::DotProduct(ChaosVeh->GetActorRightVector(), Vel));
		const bool bDrifting = SpeedKmh > 25.0f && LatSpeed > 260.0f;
		if (bDrifting && (NowSec - LastChaosDriftSfxSec) >= 1.2)
		{
			LastChaosDriftSfxSec = NowSec;
			if (UVidaLocaEffectsSubsystem* Fx = GetGameInstance() ? GetGameInstance()->GetSubsystem<UVidaLocaEffectsSubsystem>() : nullptr)
			{
				Fx->PlayVehicleDrift(GetWorld(), ChaosVeh->GetActorLocation());
			}
		}
		LastChaosSpeedKmh = SpeedKmh;
		if (UVidaLocaRealtimeSubsystem* Rt = GetGameInstance() ? GetGameInstance()->GetSubsystem<UVidaLocaRealtimeSubsystem>() : nullptr)
		{
			if (Rt->IsConnected())
			{
				Rt->SendPlayerMove(ChaosVeh->GetActorLocation(), ChaosVeh->GetActorRotation().Yaw, TEXT("drive"), ChaosVeh->GetName(), TEXT("CHAOS"), bDrifting);
			}
		}
	}

	if (!bIntroFlyInActive)
	{
		return;
	}

	IntroElapsedSec += DeltaSeconds;
	const float Alpha = FMath::Clamp(IntroElapsedSec / IntroDurationSec, 0.0f, 1.0f);
	const float Smooth = FMath::InterpEaseInOut(0.0f, 1.0f, Alpha, 2.2f);

	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		if (Char->CameraBoom)
		{
			Char->CameraBoom->TargetArmLength = FMath::Lerp(640.0f, Char->DefaultArmLength, Smooth);
			Char->CameraBoom->SocketOffset = FMath::Lerp(FVector(0.0f, 0.0f, 220.0f), Char->DefaultSocketOffset, Smooth);
		}
	}

	if (Alpha >= 1.0f)
	{
		bIntroFlyInActive = false;
	}
}

void AVidaLocaPlayerController::CancelIntroIfActive()
{
	if (!bIntroFlyInActive)
	{
		return;
	}
	bIntroFlyInActive = false;
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		if (Char->CameraBoom)
		{
			Char->CameraBoom->TargetArmLength = Char->DefaultArmLength;
			Char->CameraBoom->SocketOffset = Char->DefaultSocketOffset;
		}
	}
}

void AVidaLocaPlayerController::OnPossess(APawn* InPawn)
{
	Super::OnPossess(InPawn);
	ApplyDefaultMappingContext();
}

void AVidaLocaPlayerController::EnsureInputAssetsCreated()
{
	if (DefaultMappingContext)
	{
		return;
	}

	DefaultMappingContext = NewObject<UInputMappingContext>(this, TEXT("IMC_VidaLoca_Default"));

	auto MakeAction = [this](const TCHAR* Name, EInputActionValueType ValueType) -> UInputAction*
	{
		UInputAction* Action = NewObject<UInputAction>(this, Name);
		Action->ValueType = ValueType;
		return Action;
	};

	MoveAction = MakeAction(TEXT("IA_VidaLoca_Move"), EInputActionValueType::Axis2D);
	LookAction = MakeAction(TEXT("IA_VidaLoca_Look"), EInputActionValueType::Axis2D);
	SprintAction = MakeAction(TEXT("IA_VidaLoca_Sprint"), EInputActionValueType::Boolean);
	AimAction = MakeAction(TEXT("IA_VidaLoca_Aim"), EInputActionValueType::Boolean);
	FireAction = MakeAction(TEXT("IA_VidaLoca_Fire"), EInputActionValueType::Boolean);
	ReloadAction = MakeAction(TEXT("IA_VidaLoca_Reload"), EInputActionValueType::Boolean);
	InteractAction = MakeAction(TEXT("IA_VidaLoca_Interact"), EInputActionValueType::Boolean);
	Weapon1Action = MakeAction(TEXT("IA_VidaLoca_Weapon1"), EInputActionValueType::Boolean);
	Weapon2Action = MakeAction(TEXT("IA_VidaLoca_Weapon2"), EInputActionValueType::Boolean);
	SirenAction = MakeAction(TEXT("IA_VidaLoca_Siren"), EInputActionValueType::Boolean);
	ToggleLoginAction = MakeAction(TEXT("IA_VidaLoca_ToggleLogin"), EInputActionValueType::Boolean);
	TogglePhoneAction = MakeAction(TEXT("IA_VidaLoca_TogglePhone"), EInputActionValueType::Boolean);
	BackAction = MakeAction(TEXT("IA_VidaLoca_Back"), EInputActionValueType::Boolean);
	MeleeLightAction = MakeAction(TEXT("IA_VidaLoca_MeleeLight"), EInputActionValueType::Boolean);
	MeleeKickAction = MakeAction(TEXT("IA_VidaLoca_MeleeKick"), EInputActionValueType::Boolean);
	DodgeBlockAction = MakeAction(TEXT("IA_VidaLoca_DodgeBlock"), EInputActionValueType::Boolean);
	Weapon0Action = MakeAction(TEXT("IA_VidaLoca_Weapon0"), EInputActionValueType::Boolean);
	Weapon3Action = MakeAction(TEXT("IA_VidaLoca_Weapon3"), EInputActionValueType::Boolean);
	Weapon4Action = MakeAction(TEXT("IA_VidaLoca_Weapon4"), EInputActionValueType::Boolean);
	Weapon5Action = MakeAction(TEXT("IA_VidaLoca_Weapon5"), EInputActionValueType::Boolean);

	AddKeyMapping(DefaultMappingContext, MoveAction, EKeys::W, true, false);
	AddKeyMapping(DefaultMappingContext, MoveAction, EKeys::S, true, true);
	AddKeyMapping(DefaultMappingContext, MoveAction, EKeys::D, false, false);
	AddKeyMapping(DefaultMappingContext, MoveAction, EKeys::A, false, true);

	DefaultMappingContext->MapKey(LookAction, EKeys::Mouse2D);
	DefaultMappingContext->MapKey(SprintAction, EKeys::LeftShift);
	DefaultMappingContext->MapKey(AimAction, EKeys::RightMouseButton);
	DefaultMappingContext->MapKey(FireAction, EKeys::LeftMouseButton);
	DefaultMappingContext->MapKey(ReloadAction, EKeys::R);
	DefaultMappingContext->MapKey(InteractAction, EKeys::E);
	DefaultMappingContext->MapKey(InteractAction, EKeys::F);
	DefaultMappingContext->MapKey(Weapon0Action, EKeys::Zero);
	DefaultMappingContext->MapKey(Weapon1Action, EKeys::One);
	DefaultMappingContext->MapKey(Weapon2Action, EKeys::Two);
	DefaultMappingContext->MapKey(Weapon3Action, EKeys::Three);
	DefaultMappingContext->MapKey(Weapon4Action, EKeys::Four);
	DefaultMappingContext->MapKey(Weapon5Action, EKeys::Five);
	DefaultMappingContext->MapKey(MeleeLightAction, EKeys::Q);
	DefaultMappingContext->MapKey(MeleeKickAction, EKeys::V);
	DefaultMappingContext->MapKey(DodgeBlockAction, EKeys::C);
	DefaultMappingContext->MapKey(DodgeBlockAction, EKeys::LeftAlt);
	DefaultMappingContext->MapKey(SirenAction, EKeys::G);
	DefaultMappingContext->MapKey(ToggleLoginAction, EKeys::F1);
	DefaultMappingContext->MapKey(TogglePhoneAction, EKeys::Tab);
	DefaultMappingContext->MapKey(TogglePhoneAction, EKeys::Up);
	DefaultMappingContext->MapKey(TogglePhoneAction, EKeys::P);
	DefaultMappingContext->MapKey(BackAction, EKeys::Escape);
}

void AVidaLocaPlayerController::AddKeyMapping(
	UInputMappingContext* Context,
	UInputAction* Action,
	FKey Key,
	bool bSwizzleYXZ,
	bool bNegate)
{
	FEnhancedActionKeyMapping& Mapping = Context->MapKey(Action, Key);
	if (bSwizzleYXZ)
	{
		UInputModifierSwizzleAxis* Swizzle = NewObject<UInputModifierSwizzleAxis>(Context);
		Swizzle->Order = EInputAxisSwizzle::YXZ;
		Mapping.Modifiers.Add(Swizzle);
	}
	if (bNegate)
	{
		UInputModifierNegate* Negate = NewObject<UInputModifierNegate>(Context);
		Mapping.Modifiers.Add(Negate);
	}
}

void AVidaLocaPlayerController::ApplyDefaultMappingContext() const
{
	if (!DefaultMappingContext)
	{
		return;
	}
	if (ULocalPlayer* LP = GetLocalPlayer())
	{
		if (UEnhancedInputLocalPlayerSubsystem* Subsys = LP->GetSubsystem<UEnhancedInputLocalPlayerSubsystem>())
		{
			if (!Subsys->HasMappingContext(DefaultMappingContext))
			{
				Subsys->AddMappingContext(DefaultMappingContext, 0);
			}
		}
	}
}

void AVidaLocaPlayerController::SetupInputComponent()
{
	Super::SetupInputComponent();
	EnsureInputAssetsCreated();

	if (UEnhancedInputComponent* EnhancedInput = Cast<UEnhancedInputComponent>(InputComponent))
	{
		EnhancedInput->BindAction(MoveAction, ETriggerEvent::Triggered, this, &AVidaLocaPlayerController::OnMove);
		EnhancedInput->BindAction(MoveAction, ETriggerEvent::Completed, this, &AVidaLocaPlayerController::OnMoveReleased);
		EnhancedInput->BindAction(LookAction, ETriggerEvent::Triggered, this, &AVidaLocaPlayerController::OnLook);
		EnhancedInput->BindAction(SprintAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnSprintStarted);
		EnhancedInput->BindAction(SprintAction, ETriggerEvent::Completed, this, &AVidaLocaPlayerController::OnSprintCompleted);
		EnhancedInput->BindAction(AimAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnAimStarted);
		EnhancedInput->BindAction(AimAction, ETriggerEvent::Completed, this, &AVidaLocaPlayerController::OnAimCompleted);
		EnhancedInput->BindAction(FireAction, ETriggerEvent::Triggered, this, &AVidaLocaPlayerController::OnFireTriggered);
		EnhancedInput->BindAction(ReloadAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnReloadTriggered);
		EnhancedInput->BindAction(InteractAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnInteractTriggered);
		EnhancedInput->BindAction(Weapon1Action, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnWeapon1Triggered);
		EnhancedInput->BindAction(Weapon2Action, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnWeapon2Triggered);
		EnhancedInput->BindAction(SirenAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnSirenTriggered);
		EnhancedInput->BindAction(ToggleLoginAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnToggleLoginTriggered);
		EnhancedInput->BindAction(TogglePhoneAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnTogglePhoneTriggered);
		EnhancedInput->BindAction(BackAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnBackTriggered);
		EnhancedInput->BindAction(MeleeLightAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnMeleeLightTriggered);
		EnhancedInput->BindAction(MeleeKickAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnMeleeKickTriggered);
		EnhancedInput->BindAction(DodgeBlockAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnDodgeBlockStarted);
		EnhancedInput->BindAction(DodgeBlockAction, ETriggerEvent::Completed, this, &AVidaLocaPlayerController::OnDodgeBlockCompleted);
		EnhancedInput->BindAction(Weapon0Action, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnWeapon0Triggered);
		EnhancedInput->BindAction(Weapon3Action, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnWeapon3Triggered);
		EnhancedInput->BindAction(Weapon4Action, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnWeapon4Triggered);
		EnhancedInput->BindAction(Weapon5Action, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnWeapon5Triggered);
	}

	if (InputComponent)
	{
		InputComponent->BindTouch(IE_Pressed, this, &AVidaLocaPlayerController::OnTouchPressed);
	}
}

void AVidaLocaPlayerController::OnMove(const FInputActionValue& Value)
{
	CancelIntroIfActive();
	const FVector2D Axis = Value.Get<FVector2D>();
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->HandleMoveInput(Axis);
	}
	else if (AVidaLocaVehiclePawn* Vehicle = Cast<AVidaLocaVehiclePawn>(GetPawn()))
	{
		Vehicle->ApplyThrottleAndBrake(Axis.Y);
		Vehicle->ApplySteering(Axis.X);
	}
	else if (AWheeledVehiclePawn* ChaosVeh = Cast<AWheeledVehiclePawn>(GetPawn()))
	{
		if (UChaosVehicleMovementComponent* MoveComp = ChaosVeh->GetVehicleMovementComponent())
		{
			MoveComp->SetThrottleInput(Axis.Y >= 0.0f ? FMath::Clamp(Axis.Y, 0.0f, 1.0f) : 0.0f);
			MoveComp->SetBrakeInput(Axis.Y < 0.0f ? FMath::Clamp(-Axis.Y, 0.0f, 1.0f) : 0.0f);
			MoveComp->SetSteeringInput(FMath::Clamp(Axis.X, -1.0f, 1.0f));
		}
	}
}

void AVidaLocaPlayerController::OnMoveReleased(const FInputActionValue&)
{
	if (AVidaLocaVehiclePawn* Vehicle = Cast<AVidaLocaVehiclePawn>(GetPawn()))
	{
		Vehicle->ApplyThrottleAndBrake(0.0f);
		Vehicle->ApplySteering(0.0f);
	}
	else if (AWheeledVehiclePawn* ChaosVeh = Cast<AWheeledVehiclePawn>(GetPawn()))
	{
		if (UChaosVehicleMovementComponent* MoveComp = ChaosVeh->GetVehicleMovementComponent())
		{
			MoveComp->SetThrottleInput(0.0f);
			MoveComp->SetBrakeInput(0.0f);
			MoveComp->SetSteeringInput(0.0f);
		}
	}
}

void AVidaLocaPlayerController::OnLook(const FInputActionValue& Value)
{
	const FVector2D Look = Value.Get<FVector2D>();
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->HandleLookInput(Look);
	}
	else if (AVidaLocaVehiclePawn* Vehicle = Cast<AVidaLocaVehiclePawn>(GetPawn()))
	{
		Vehicle->AddCameraLookInput(Look);
	}
	else if (AWheeledVehiclePawn* ChaosVeh = Cast<AWheeledVehiclePawn>(GetPawn()))
	{
		ChaosVeh->AddControllerYawInput(Look.X);
		ChaosVeh->AddControllerPitchInput(-Look.Y);
	}
}

void AVidaLocaPlayerController::OnSprintStarted()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->SetSprinting(true);
	}
	else if (AVidaLocaVehiclePawn* Vehicle = Cast<AVidaLocaVehiclePawn>(GetPawn()))
	{
		Vehicle->SetHandbrake(true);
	}
	else if (AWheeledVehiclePawn* ChaosVeh = Cast<AWheeledVehiclePawn>(GetPawn()))
	{
		if (UChaosVehicleMovementComponent* MoveComp = ChaosVeh->GetVehicleMovementComponent())
		{
			MoveComp->SetHandbrakeInput(true);
		}
	}
}

void AVidaLocaPlayerController::OnSprintCompleted()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->SetSprinting(false);
	}
	else if (AVidaLocaVehiclePawn* Vehicle = Cast<AVidaLocaVehiclePawn>(GetPawn()))
	{
		Vehicle->SetHandbrake(false);
	}
	else if (AWheeledVehiclePawn* ChaosVeh = Cast<AWheeledVehiclePawn>(GetPawn()))
	{
		if (UChaosVehicleMovementComponent* MoveComp = ChaosVeh->GetVehicleMovementComponent())
		{
			MoveComp->SetHandbrakeInput(false);
		}
	}
}

void AVidaLocaPlayerController::OnAimStarted()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->SetAiming(true);
	}
}

void AVidaLocaPlayerController::OnAimCompleted()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->SetAiming(false);
	}
}

void AVidaLocaPlayerController::OnFireTriggered()
{
	if (bShowMouseCursor)
	{
		float MouseX = 0.0f;
		float MouseY = 0.0f;
		if (GetMousePosition(MouseX, MouseY))
		{
			if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(GetHUD()))
			{
				if (HUD->HandleScreenTap(FVector2D(MouseX, MouseY)))
				{
					return;
				}
			}
		}
	}

	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->FireEquippedWeapon();
	}
}

void AVidaLocaPlayerController::OnReloadTriggered()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->ReloadEquippedWeapon();
	}
}

void AVidaLocaPlayerController::OnTouchPressed(ETouchIndex::Type, FVector Location)
{
	if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(GetHUD()))
	{
		HUD->HandleScreenTap(FVector2D(Location.X, Location.Y));
	}
}

bool AVidaLocaPlayerController::EnterGenericChaosVehicle(AVidaLocaCharacter* Driver, AWheeledVehiclePawn* ChaosVehicle)
{
	if (!Driver || !ChaosVehicle || ChaosVehicle->GetController())
	{
		return false;
	}

	StoredOnFootCharacter = Driver;
	PossessedChaosVehicle = ChaosVehicle;
	Driver->SetDrivingChaosVehicle(ChaosVehicle);
	Driver->SetActorHiddenInGame(true);
	Driver->SetActorEnableCollision(false);
	Driver->AttachToActor(ChaosVehicle, FAttachmentTransformRules::KeepWorldTransform);
	Possess(ChaosVehicle);
	return true;
}

bool AVidaLocaPlayerController::ExitGenericChaosVehicle()
{
	AVidaLocaCharacter* Driver = StoredOnFootCharacter.Get();
	AWheeledVehiclePawn* ChaosVeh = PossessedChaosVehicle.Get();
	if (!Driver || !ChaosVeh)
	{
		return false;
	}

	if (UChaosVehicleMovementComponent* MoveComp = ChaosVeh->GetVehicleMovementComponent())
	{
		MoveComp->SetThrottleInput(0.0f);
		MoveComp->SetBrakeInput(0.0f);
		MoveComp->SetSteeringInput(0.0f);
		MoveComp->SetHandbrakeInput(true);
	}

	FVector SafeExitLoc = ChaosVeh->GetActorTransform().TransformPosition(FVector(-60.0f, -210.0f, 100.0f));
	if (UWorld* World = GetWorld())
	{
		static const FVector Offsets[] = {
			FVector(0.0f, -220.0f, 100.0f),
			FVector(0.0f, 220.0f, 100.0f),
			FVector(-280.0f, 0.0f, 110.0f),
			FVector(0.0f, 0.0f, 230.0f),
		};
		FCollisionQueryParams Params(SCENE_QUERY_STAT(VidaLocaChaosExit), false, ChaosVeh);
		for (const FVector& Off : Offsets)
		{
			const FVector TestLoc = ChaosVeh->GetActorTransform().TransformPosition(Off);
			FHitResult Hit;
			if (!World->LineTraceSingleByChannel(Hit, ChaosVeh->GetActorLocation() + FVector(0, 0, 80), TestLoc, ECC_Visibility, Params))
			{
				SafeExitLoc = TestLoc;
				break;
			}
		}
	}
	LastChaosSpeedKmh = 0.0f;
	Driver->DetachFromActor(FDetachmentTransformRules::KeepWorldTransform);
	Driver->SetActorLocationAndRotation(SafeExitLoc, FRotator(0.0f, ChaosVeh->GetActorRotation().Yaw, 0.0f));
	Driver->SetActorHiddenInGame(false);
	Driver->SetActorEnableCollision(true);
	Driver->SetDrivingChaosVehicle(nullptr);

	StoredOnFootCharacter.Reset();
	PossessedChaosVehicle.Reset();
	Possess(Driver);
	return true;
}

void AVidaLocaPlayerController::OnInteractTriggered()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->TryInteractOrEnterVehicle();
	}
	else if (AVidaLocaVehiclePawn* Vehicle = Cast<AVidaLocaVehiclePawn>(GetPawn()))
	{
		Vehicle->ExitVehicle();
	}
	else if (PossessedChaosVehicle.IsValid())
	{
		ExitGenericChaosVehicle();
	}
}

void AVidaLocaPlayerController::OnWeapon1Triggered()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->EquipGlock19();
	}
}

void AVidaLocaPlayerController::OnWeapon2Triggered()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->EquipDesertEagle();
	}
}

void AVidaLocaPlayerController::OnSirenTriggered()
{
	if (AVidaLocaVehiclePawn* Vehicle = Cast<AVidaLocaVehiclePawn>(GetPawn()))
	{
		Vehicle->ToggleSiren();
	}
}

void AVidaLocaPlayerController::OnToggleLoginTriggered()
{
	AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(GetHUD());
	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			if (Api->GetAccessToken().IsEmpty())
			{
				if (HUD && !HUD->IsAdultAgeConfirmed())
				{
					HUD->PromptAdultAgeGate();
					return;
				}
				Api->LoginAsGuest();
				if (HUD)
				{
					HUD->PushNarrativeFeed(TEXT("Conectando sesion +18..."));
				}
				return;
			}
		}
	}

	if (HUD)
	{
		HUD->ToggleLoginPanel();
	}
}

void AVidaLocaPlayerController::OnTogglePhoneTriggered()
{
	if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(GetHUD()))
	{
		HUD->TogglePhonePanel();
	}
}

void AVidaLocaPlayerController::OnBackTriggered()
{
	if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(GetHUD()))
	{
		if (HUD->IsPhoneVisible())
		{
			HUD->TogglePhonePanel();
			return;
		}
		if (HUD->IsCasinoStationUIOpen())
		{
			if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
			{
				Char->ExitCasinoStation();
			}
			else
			{
				HUD->CloseCasinoStationUI();
			}
			return;
		}
	}
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		if (Char->IsSeatedAtCasinoStation())
		{
			Char->ExitCasinoStation();
		}
	}
}

void AVidaLocaPlayerController::OnMeleeLightTriggered()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->PerformMeleeLight();
	}
}

void AVidaLocaPlayerController::OnMeleeKickTriggered()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->PerformMeleeHeavyKick();
	}
}

void AVidaLocaPlayerController::OnDodgeBlockStarted()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->PerformDodgeOrBlock(true);
	}
}

void AVidaLocaPlayerController::OnDodgeBlockCompleted()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn()))
	{
		Char->PerformDodgeOrBlock(false);
	}
}

void AVidaLocaPlayerController::OnWeapon0Triggered()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn())) { Char->EquipWeaponSlot(0); }
}

void AVidaLocaPlayerController::OnWeapon3Triggered()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn())) { Char->EquipWeaponSlot(3); }
}

void AVidaLocaPlayerController::OnWeapon4Triggered()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn())) { Char->EquipWeaponSlot(4); }
}

void AVidaLocaPlayerController::OnWeapon5Triggered()
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(GetPawn())) { Char->EquipWeaponSlot(5); }
}
