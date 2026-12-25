#include "VidaLocaCasinoStation.h"
#include "Camera/CameraComponent.h"
#include "Components/SphereComponent.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/PackageName.h"
#include "UI/VidaLocaHUD.h"

AVidaLocaCasinoStation::AVidaLocaCasinoStation()
{
	PrimaryActorTick.bCanEverTick = false;

	SceneRoot = CreateDefaultSubobject<USceneComponent>(TEXT("SceneRoot"));
	SetRootComponent(SceneRoot);

	InteractionSphere = CreateDefaultSubobject<USphereComponent>(TEXT("InteractionSphere"));
	InteractionSphere->SetupAttachment(SceneRoot);
	InteractionSphere->InitSphereRadius(220.0f);
	InteractionSphere->SetCollisionEnabled(ECollisionEnabled::QueryOnly);
	InteractionSphere->SetCollisionResponseToAllChannels(ECR_Ignore);
	InteractionSphere->SetCollisionResponseToChannel(ECC_Pawn, ECR_Overlap);
	InteractionSphere->SetGenerateOverlapEvents(true);

	SeatAnchor = CreateDefaultSubobject<USceneComponent>(TEXT("SeatAnchor"));
	SeatAnchor->SetupAttachment(SceneRoot);
	SeatAnchor->SetRelativeLocation(FVector(-120.0f, 0.0f, 0.0f));

	TableCamera = CreateDefaultSubobject<UCameraComponent>(TEXT("TableCamera"));
	TableCamera->SetupAttachment(SceneRoot);
	TableCamera->SetRelativeLocation(FVector(-165.0f, 0.0f, 155.0f));
	TableCamera->SetRelativeRotation(FRotator(-18.0f, 0.0f, 0.0f));
	TableCamera->SetFieldOfView(68.0f);
	TableCamera->bUsePawnControlRotation = false;
}

void AVidaLocaCasinoStation::BeginPlay()
{
	Super::BeginPlay();

	if (InteractionSphere)
	{
		InteractionSphere->OnComponentBeginOverlap.AddUniqueDynamic(this, &AVidaLocaCasinoStation::HandleOverlapBegin);
		InteractionSphere->OnComponentEndOverlap.AddUniqueDynamic(this, &AVidaLocaCasinoStation::HandleOverlapEnd);
	}
}

bool AVidaLocaCasinoStation::IsDoorStation() const
{
	return StationType == EVidaLocaCasinoStationType::EntranceDoor
		|| StationType == EVidaLocaCasinoStationType::ExitDoor;
}

FString AVidaLocaCasinoStation::GetPromptText() const
{
	switch (StationType)
	{
	case EVidaLocaCasinoStationType::SlotMachine:
		return FString::Printf(TEXT("[E] Jugar %s"), *StationLabel);
	case EVidaLocaCasinoStationType::BlackjackTable:
		return FString::Printf(TEXT("[E] Sentarse en %s"), *StationLabel);
	case EVidaLocaCasinoStationType::RouletteTable:
		return FString::Printf(TEXT("[E] Apostar en %s"), *StationLabel);
	case EVidaLocaCasinoStationType::PokerTable:
		return FString::Printf(TEXT("[E] Unirse a %s"), *StationLabel);
	case EVidaLocaCasinoStationType::EntranceDoor:
		return TEXT("[E] Entrar al Gran Casino Madrid");
	case EVidaLocaCasinoStationType::ExitDoor:
		return TEXT("[E] Salir a la ciudad");
	default:
		return FString::Printf(TEXT("[E] %s"), *StationLabel);
	}
}

bool AVidaLocaCasinoStation::Interact(AVidaLocaCharacter* Player)
{
	if (!Player)
	{
		return false;
	}

	APlayerController* PC = Cast<APlayerController>(Player->GetController());

	if (IsDoorStation())
	{
		const FString MapToOpen = TargetMapName.IsEmpty()
			? (StationType == EVidaLocaCasinoStationType::ExitDoor ? TEXT("L_MadridCentro_GranVia") : TEXT("L_Casino_Madrid_Luxury"))
			: TargetMapName;

		const FString PackagePath = FString::Printf(TEXT("/Game/Maps/%s"), *MapToOpen);
		if (FPackageName::DoesPackageExist(PackagePath))
		{
			UGameplayStatics::OpenLevel(this, FName(*MapToOpen));
			return true;
		}
		if (PC)
		{
			if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
			{
				HUD->PushNarrativeFeed(FString::Printf(TEXT("Mapa %s aun no empaquetado."), *MapToOpen), true);
			}
		}
		return false;
	}

	if (SeatAnchor)
	{
		const FVector AnchorLoc = SeatAnchor->GetComponentLocation();
		const FRotator LookRot(0.0f, SeatAnchor->GetComponentRotation().Yaw, 0.0f);
		Player->SetActorLocationAndRotation(
			FVector(AnchorLoc.X, AnchorLoc.Y, Player->GetActorLocation().Z),
			LookRot,
			false);
	}

	Player->EnterCasinoStation(this);

	if (UCharacterMovementComponent* MoveComp = Player->GetCharacterMovement())
	{
		MoveComp->StopMovementImmediately();
		MoveComp->DisableMovement();
	}

	if (PC)
	{
		PC->SetViewTargetWithBlend(this, 0.45f, VTBlend_Cubic);
		PC->bShowMouseCursor = true;
		FInputModeGameAndUI InputMode;
		InputMode.SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock);
		InputMode.SetHideCursorDuringCapture(false);
		PC->SetInputMode(InputMode);

		if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
		{
			HUD->OpenCasinoStationUI(this);
		}
	}

	return true;
}

void AVidaLocaCasinoStation::StandUp(AVidaLocaCharacter* Player)
{
	if (!Player)
	{
		return;
	}

	Player->ClearCasinoStation();

	if (UCharacterMovementComponent* MoveComp = Player->GetCharacterMovement())
	{
		MoveComp->SetMovementMode(MOVE_Walking);
	}

	if (APlayerController* PC = Cast<APlayerController>(Player->GetController()))
	{
		PC->SetViewTargetWithBlend(Player, 0.35f, VTBlend_Cubic);
		PC->bShowMouseCursor = false;
		PC->SetInputMode(FInputModeGameOnly());

		if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
		{
			HUD->CloseCasinoStationUI();
		}
	}
}

void AVidaLocaCasinoStation::HandleOverlapBegin(
	UPrimitiveComponent*,
	AActor* OtherActor,
	UPrimitiveComponent*,
	int32,
	bool,
	const FHitResult&)
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(OtherActor))
	{
		if (Char->IsLocallyControlled())
		{
			Char->SetNearbyCasinoStation(this);
		}
	}
}

void AVidaLocaCasinoStation::HandleOverlapEnd(
	UPrimitiveComponent*,
	AActor* OtherActor,
	UPrimitiveComponent*,
	int32)
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(OtherActor))
	{
		if (Char->IsLocallyControlled() && Char->GetNearbyCasinoStation() == this)
		{
			Char->SetNearbyCasinoStation(nullptr);
		}
	}
}
