#include "VidaLocaPlayerController.h"
#include "Engine/GameInstance.h"
#include "Engine/LocalPlayer.h"
#include "EnhancedInputComponent.h"
#include "EnhancedInputSubsystems.h"
#include "InputAction.h"
#include "InputMappingContext.h"
#include "InputModifiers.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Gameplay/VidaLocaVehiclePawn.h"
#include "Network/VidaLocaApiSubsystem.h"
#include "UI/VidaLocaHUD.h"

void AVidaLocaPlayerController::BeginPlay()
{
	Super::BeginPlay();
	bEnableClickEvents = true;
	bEnableTouchEvents = true;
	ApplyDefaultMappingContext();
#if PLATFORM_ANDROID
	SetVirtualJoystickVisibility(true);
#endif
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
	DefaultMappingContext->MapKey(Weapon1Action, EKeys::One);
	DefaultMappingContext->MapKey(Weapon2Action, EKeys::Two);
	DefaultMappingContext->MapKey(SirenAction, EKeys::G);
	DefaultMappingContext->MapKey(ToggleLoginAction, EKeys::F1);
	DefaultMappingContext->MapKey(TogglePhoneAction, EKeys::P);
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
		EnhancedInput->BindAction(FireAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnFireTriggered);
		EnhancedInput->BindAction(ReloadAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnReloadTriggered);
		EnhancedInput->BindAction(InteractAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnInteractTriggered);
		EnhancedInput->BindAction(Weapon1Action, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnWeapon1Triggered);
		EnhancedInput->BindAction(Weapon2Action, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnWeapon2Triggered);
		EnhancedInput->BindAction(SirenAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnSirenTriggered);
		EnhancedInput->BindAction(ToggleLoginAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnToggleLoginTriggered);
		EnhancedInput->BindAction(TogglePhoneAction, ETriggerEvent::Started, this, &AVidaLocaPlayerController::OnTogglePhoneTriggered);
	}

	if (InputComponent)
	{
		InputComponent->BindTouch(IE_Pressed, this, &AVidaLocaPlayerController::OnTouchPressed);
	}
}

void AVidaLocaPlayerController::OnMove(const FInputActionValue& Value)
{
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
}

void AVidaLocaPlayerController::OnMoveReleased(const FInputActionValue&)
{
	if (AVidaLocaVehiclePawn* Vehicle = Cast<AVidaLocaVehiclePawn>(GetPawn()))
	{
		Vehicle->ApplyThrottleAndBrake(0.0f);
		Vehicle->ApplySteering(0.0f);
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
